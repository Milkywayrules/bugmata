import { createServer, type IncomingMessage, type Server } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { bugIds, bugs } from "./bugs.ts";
import { accessToken, account } from "./planted-secrets.ts";
import { Shops, type Shop } from "./shop.ts";

export type SeenRequest = { method: string; path: string; status: number };
export type PracticeOptions = {
  /** Ids of the bugs that this build no longer has. */
  fixed?: ReadonlySet<string>;
  /** How many changed shops to remember. */
  maxShops?: number;
  /** Called after each API answer. The tests use it to know what really happened. */
  onRequest?: (request: SeenRequest) => void;
};

const publicDir = new URL("../public/", import.meta.url);
const types: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};
const maxBody = 100_000;
/** Photos from a camera must fit, or the bug about their names cannot be seen. */
const maxPhoto = 20_000_000;
const sessionCookie = "practice_session";

/** Read once at the start, so a request can only ever name a file in this list. */
const assets = new Map(
  readdirSync(publicDir)
    .filter((file) => extname(file) in types)
    .map((file) => [
      `/${file}`,
      { type: types[extname(file)]!, body: readFileSync(new URL(file, publicDir)) },
    ]),
);
const pages = new Map(
  readdirSync(new URL("pages/", publicDir)).map((file) => {
    const name = file.replace(/\.html$/, "");
    return [
      name === "home" ? "/" : `/${name}`,
      readFileSync(new URL(`pages/${file}`, publicDir), "utf8"),
    ];
  }),
);
const menu = [
  ["/", "Home"],
  ["/orders", "Orders"],
  ["/customers", "Customers"],
  ["/products", "Products"],
  ["/cart", "Cart"],
  ["/checkout", "Checkout"],
  ["/pay", "Pay"],
  ["/activity", "Activity"],
  ["/report", "Report"],
  ["/settings", "Settings"],
  ["/sign-in", "Sign in"],
] as const;

export function buildName(fixed: ReadonlySet<string>): string {
  if (fixed.size === 0) return "every bug present";
  if (fixed.size === bugIds.size) return "every bug fixed";
  return `${fixed.size} of ${bugIds.size} bugs fixed`;
}

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

function document(path: string, content: string, build: string): string {
  const title = /<h1>(.*?)<\/h1>/.exec(content)?.[1] ?? "Practice Roastery";
  const framed = path === "/card-form";
  const links = menu
    .map(
      ([href, label]) =>
        `<a href="${href}"${href === path ? ' aria-current="page"' : ""}>${label}</a>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Practice Roastery</title>
<link rel="icon" href="/icon.svg">
<link rel="stylesheet" href="/style.css">
</head>
<body>
${framed ? "" : `<header><strong>Practice Roastery</strong><nav aria-label="Main">${links}</nav></header>`}
<main>
${content}
</main>
${framed ? "" : `<footer>A made-up shop for trying usetarsee. This build has ${escape(build)}.</footer>`}
</body>
</html>`;
}

function answerSheet(fixed: ReadonlySet<string>): string {
  const items = bugs.map(
    (bug) => `<article>
<h2>${escape(bug.title)}</h2>
<p><code>${bug.id}</code> on <a href="${bug.page}">${escape(bug.page)}</a>, ${fixed.has(bug.id) ? "fixed" : "present"} in this build</p>
<ol>${bug.steps.map((step) => `<li>${escape(step)}</li>`).join("")}</ol>
<p><strong>Expected:</strong> ${escape(bug.expected)}</p>
<p><strong>Actual:</strong> ${escape(bug.actual)}</p>
</article>`,
  );
  return `<h1>Known bugs</h1>
<p>These are the answers. To practise, look for the bugs yourself first.</p>
<p>Press Start over before each bug, because one bug can get in the way of another.</p>
<button id="reset">Start over</button>
<p role="status"></p>
${items.join("\n")}
<script type="module" src="/home.js"></script>`;
}

function parseAddress(address = "/"): URL {
  // Adding the origin in front, and not as a base, keeps "//other" a path.
  const url = URL.parse(address.startsWith("/") ? `http://practice.invalid${address}` : address);
  if (!url) throw new HttpError(400, "Bad address");
  return url;
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) throw new HttpError(413, "Too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    const value: unknown = JSON.parse((await readBody(request)).toString("utf8"));
    if (value && typeof value === "object" && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(400, "Expected a JSON object");
}

const text = (value: unknown, max = 200) => {
  if (typeof value !== "string" || value.length > max)
    throw new HttpError(400, "Expected a short text");
  return value;
};

type Call = { request: IncomingMessage; url: URL; shop: Shop; fixed: ReadonlySet<string> };
type Answer = { status?: number; json?: unknown; raw?: string };
type Handler = (call: Call) => Answer | Promise<Answer>;

function findOrder(shop: Shop, id: unknown) {
  const order = shop.orders.find((candidate) => candidate.id === id);
  if (!order) throw new HttpError(404, "No such order");
  return order;
}

const api: Record<string, Handler> = {
  "GET /api/customers": async ({ url, shop }) => {
    const query = (url.searchParams.get("q") ?? "").toLowerCase();
    // Short searches match more and take longer, as they do in a real database.
    // One letter is quicker than two, so that the answer for two is always the last.
    if (query) await wait([0, 600, 900][query.length] ?? 50);
    return {
      json: shop.customers.filter((customer) => customer.name.toLowerCase().includes(query)),
    };
  },
  "POST /api/customers": async ({ request, shop, fixed }) => {
    const body = await readJson(request);
    const name = text(body.name);
    if (!fixed.has("apostrophe-name") && name.includes("'")) {
      return { status: 500, json: { error: "syntax error at or near the name" } };
    }
    const customer = { id: shop.customers.length + 1, name, email: text(body.email) };
    if (shop.customers.length < 200) shop.customers.push(customer);
    return { status: 201, json: customer };
  },
  "GET /api/orders": ({ shop }) => ({ json: shop.orders.filter((order) => !order.archived) }),
  "POST /api/orders/archive": async ({ request, shop }) => {
    const { ids } = await readJson(request);
    if (!Array.isArray(ids)) throw new HttpError(400, "Expected ids");
    const chosen = shop.orders.filter((order) => !order.archived && ids.includes(order.id));
    for (const order of chosen) order.archived = true;
    return { json: { archived: chosen.length } };
  },
  "POST /api/orders/refund": async ({ request, shop, fixed }) => {
    const order = findOrder(shop, (await readJson(request)).id);
    await wait(150);
    if (!fixed.has("double-refund") || order.refunds === 0) order.refunds += 1;
    return { json: { refunds: order.refunds } };
  },
  "POST /api/orders/note": async ({ request, shop }) => {
    const body = await readJson(request);
    const order = findOrder(shop, body.id);
    order.note = text(body.note);
    return { json: { note: order.note } };
  },
  "GET /api/cart": ({ shop }) => {
    const price = 200_000;
    const discount = shop.coupon ? price / 10 : 0;
    return {
      json: {
        price,
        discount,
        total: price - discount,
        coupon: shop.coupon ? { code: shop.coupon } : null,
      },
    };
  },
  "PUT /api/cart/coupon": async ({ request, shop }) => {
    const { code } = await readJson(request);
    if (code !== null && code !== "HEMAT10")
      return { status: 422, json: { error: "Unknown coupon" } };
    shop.coupon = code;
    return { json: { coupon: code } };
  },
  "POST /api/checkout": () => ({ status: 201, json: { number: 1013 } }),
  "GET /api/products": ({ shop }) => ({ json: shop.products }),
  "PUT /api/products/order": async ({ request, shop }) => {
    const { ids } = await readJson(request);
    if (!Array.isArray(ids)) throw new HttpError(400, "Expected ids");
    shop.products = [...new Set(ids)].flatMap(
      (id) => shop.products.find((product) => product.id === id) ?? [],
    );
    return { json: shop.products };
  },
  "POST /api/products/photo": async ({ request, url, fixed }) => {
    // The photo is read and thrown away. Only its name matters here.
    let size = 0;
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxPhoto) throw new HttpError(413, "Too large");
    }
    const name = text(url.searchParams.get("name"));
    const checked = fixed.has("capital-file-name") ? name.toLowerCase() : name;
    return /\.(jpg|png)$/.test(checked) ? { status: 201, json: {} } : { status: 415, json: {} };
  },
  "GET /api/activity": ({ url }) => {
    const from = Math.max(0, Math.min(60, Number(url.searchParams.get("from")) || 0));
    const entries = Array.from({ length: Math.min(20, 60 - from) }, (_, i) => ({
      number: from + i + 1,
    }));
    return { json: { entries, total: 60 } };
  },
  "GET /api/report": ({ shop, fixed }) => {
    const whole = JSON.stringify({ rows: shop.orders.map((order) => [order.id, order.total]) });
    return { raw: fixed.has("endless-export") ? whole : whole.slice(0, whole.length / 2) };
  },
  "GET /api/settings": ({ shop }) => ({ json: { shopName: shop.shopName } }),
  "PUT /api/settings": async ({ request, shop }) => {
    shop.shopName = text((await readJson(request)).shopName);
    return { json: { shopName: shop.shopName } };
  },
  "POST /api/sign-in": async ({ request, fixed }) => {
    const body = await readJson(request);
    const typed = text(body.email);
    const email = fixed.has("capital-email") ? typed.toLowerCase() : typed;
    return email === account.email && body.password === account.password
      ? { json: { token: accessToken } }
      : { status: 401, json: { error: "Wrong email or password" } };
  },
  "GET /api/me": ({ request }) =>
    request.headers.authorization === `Bearer ${accessToken}`
      ? { json: { name: "Practice tester" } }
      : { status: 401, json: { error: "Not signed in" } },
};

export function createPracticeServer({
  fixed = new Set(),
  onRequest,
  maxShops,
}: PracticeOptions = {}): Server {
  const shops = new Shops(maxShops);
  const build = `export const fixed = new Set(${JSON.stringify([...fixed])});\n`;
  const answers = document("/bugs", answerSheet(fixed), buildName(fixed));

  const server = createServer(async (request, response) => {
    response.setHeader(
      "content-security-policy",
      "default-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
    );
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "same-origin");
    response.setHeader("cache-control", "no-store");
    const send = (status: number, type: string, body: string | Buffer) => {
      response.writeHead(status, { "content-type": type });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    const html = "text/html; charset=utf-8";
    const method = request.method === "HEAD" ? "GET" : request.method;
    let isApi = false;
    let path = "";
    const finish = (status: number, body: string) => {
      onRequest?.({ method: request.method ?? "", path, status });
      send(status, "application/json; charset=utf-8", body);
    };

    try {
      const url = parseAddress(request.url);
      path = url.pathname;
      isApi = path.startsWith("/api/");

      if (method === "GET" && !isApi) {
        const asset = assets.get(path);
        const page = pages.get(path);
        if (asset) return send(200, asset.type, asset.body);
        if (path === "/build.js") return send(200, types[".js"]!, build);
        if (path === "/bugs") return send(200, html, answers);
        if (page === undefined)
          return send(404, html, document("", "<h1>Page not found</h1>", buildName(fixed)));
      }

      // Browsers share cookies between ports, and two builds often run side by side.
      const cookieName = `${sessionCookie}_${request.socket.localPort}`;
      const cookie = new RegExp(`(?:^|; )${cookieName}=([^;]+)`).exec(
        request.headers.cookie ?? "",
      )?.[1];
      const visitor = shops.get(
        cookie,
        method !== "GET" && Object.hasOwn(api, `${method} ${path}`),
      );
      // Readable by scripts on purpose, so that a capture tool could leak it.
      if (visitor.id !== cookie)
        response.setHeader("set-cookie", `${cookieName}=${visitor.id}; Path=/; SameSite=Lax`);

      if (!isApi) {
        const page = method === "GET" ? pages.get(path) : undefined;
        return page === undefined
          ? send(405, "text/plain", "Method not allowed")
          : send(200, html, document(path, page, buildName(fixed)));
      }
      if (method === "POST" && path === "/api/reset") {
        shops.forget(visitor.id);
        return finish(200, "{}");
      }
      const name = `${method} ${path}`;
      const handler = Object.hasOwn(api, name) ? api[name] : undefined;
      if (!handler) throw new HttpError(404, "Not found");
      const answer = await handler({ request, url, shop: visitor.shop, fixed });
      finish(answer.status ?? 200, answer.raw ?? JSON.stringify(answer.json));
    } catch (error) {
      // The visitor left in the middle of an upload.
      if (request.destroyed && !request.complete) return;
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 413) response.setHeader("connection", "close");
      if (status === 500) console.error(error);
      if (isApi)
        finish(
          status,
          JSON.stringify({ error: status === 500 ? "Unexpected error" : (error as Error).message }),
        );
      else
        send(status, "text/plain", status === 500 ? "Unexpected error" : (error as Error).message);
    }
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 60_000;
  return server;
}

export function listen(server: Server, port = 0, host = "127.0.0.1"): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const address = server.address();
      const used = typeof address === "object" && address ? address.port : port;
      resolve(`http://localhost:${used}`);
    });
  });
}
