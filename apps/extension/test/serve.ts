// A real API on a new and empty database, with the built web app for /connect. The
// person who opens that page is already signed in. Playwright starts this. It needs
// `bun scripts/dev-services.ts`. It also serves the page that the tests record.
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { type ClientSettings, getMe } from "@usetarsee/contract/client";
import { devEnv, PORTS } from "../../../scripts/dev-env.ts";

const DATABASE = "usetarsee_extension_test";
const EMAIL = "qa@example.test";
const origin = `http://localhost:${PORTS.extensionTest}`;
const apiPort = PORTS.extensionTest + 1;
const mail = await mkdtemp(`${tmpdir()}/usetarsee-extension-mail-`);
const cwd = fileURLToPath(new URL("../../api", import.meta.url));
const web = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (!(await Bun.file(`${web}/index.html`).exists())) {
  throw new Error("Build the web app first: bun run build in apps/web");
}
const env = {
  ...process.env,
  ...devEnv(DATABASE, mail),
  PORT: String(apiPort),
  PUBLIC_URL: origin,
};

const admin = new Bun.SQL(devEnv("postgres").DATABASE_ADMIN_URL);
await admin.unsafe(`drop database if exists ${DATABASE} with (force)`);
await admin.unsafe(`create database ${DATABASE}`);
await admin.close();

const output = { stdout: "inherit", stderr: "inherit" } as const;
if (!Bun.spawnSync(["bun", "src/db/migrate.ts"], { cwd, env, ...output }).success) process.exit(1);
const api = Bun.spawn(["bun", "src/server.ts"], { cwd, env, ...output });

const forward = (path: string, init?: RequestInit) =>
  fetch(`http://127.0.0.1:${apiPort}${path}`, { ...init, redirect: "manual" });

let person: Promise<{ client: ClientSettings; cookies: Map<string, string> }> | undefined;
async function signIn() {
  // A code works only in the browser that asked for it, so keep the cookies.
  const cookies = new Map<string, string>();
  const cookie = () => [...cookies].map((pair) => pair.join("=")).join("; ");
  const post = async (path: string, body: object) => {
    const answer = await forward(path, {
      method: "POST",
      headers: { "content-type": "application/json", origin, cookie: cookie() },
      body: JSON.stringify(body),
    });
    for (const line of answer.headers.getSetCookie()) {
      const [, key, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      cookies.set(key!, value!);
    }
    return answer;
  };
  await post("/api/auth/email-otp/send-verification-otp", { email: EMAIL, type: "sign-in" });
  const { text } = JSON.parse(
    await readFile(`${mail}/${encodeURIComponent(EMAIL)}.json`, "utf8"),
  ) as { text: string };
  await post("/api/auth/sign-in/email-otp", { email: EMAIL, otp: /\d{6}/.exec(text)?.[0] });
  const client: ClientSettings = {
    server: origin,
    fetch: (url, init) => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie());
      headers.set("origin", origin);
      return forward(new URL(url).pathname, { ...init, headers });
    },
  };
  // The first question makes the person's first project.
  await getMe({ client });
  return { client, cookies };
}

const page = Bun.serve({
  port: PORTS.extensionTest,
  // Two names for one address, so that the tests have two sites.
  hostname: "127.0.0.1",
  async fetch(request) {
    const { pathname, search } = new URL(request.url);
    if (pathname.startsWith("/api/")) {
      const body = request.body ? await request.text() : undefined;
      return forward(pathname + search, { method: request.method, headers: request.headers, body });
    }
    // Lets a test read what has arrived, as a person of the project.
    if (pathname.startsWith("/as-person/")) {
      const { client } = await (person ??= signIn());
      return client.fetch!(origin + pathname.replace("/as-person", "/api"), { headers: {} });
    }
    if (pathname === "/shop") return new Response(Bun.file(`${import.meta.dir}/shop.html`));
    if (pathname === "/shop/pay") return new Response("No", { status: 500 });
    // Easy to find in a video. With an address behind the `?`, it soon goes there.
    if (pathname === "/red") {
      const next = search
        ? `<script>setTimeout(() => location.replace(decodeURIComponent(location.search.slice(1))), 150)</script>`
        : "";
      return new Response(
        `<!doctype html><title>Red</title><body style="background:#f00">${next}`,
        { headers: { "content-type": "text/html" } },
      );
    }
    // The browser keeps showing the page before this one until the style is there.
    if (pathname === "/slow") {
      return new Response(
        '<!doctype html><title>Slow</title><link rel="stylesheet" href="/slow.css"><p>Here at last',
        { headers: { "content-type": "text/html" } },
      );
    }
    // Draws itself with a script. Until then the browser may keep showing the page before.
    if (pathname === "/busy") {
      return new Response(
        '<!doctype html><title>Busy</title><body><script src="/busy.js"></script>',
        { headers: { "content-type": "text/html" } },
      );
    }
    if (pathname === "/busy.js") {
      await Bun.sleep(100);
      return new Response(
        `const until = performance.now() + 1200;
         while (performance.now() < until);
         document.body.style.background = "#fff";
         document.body.append("Here at last");`,
        { headers: { "content-type": "text/javascript" } },
      );
    }
    if (pathname === "/slow.css") {
      await Bun.sleep(1200);
      return new Response("body{background:#fff}", { headers: { "content-type": "text/css" } });
    }
    if (pathname === "/frame") {
      return new Response("<!doctype html><title>Frame</title>Card form of another site", {
        headers: { "content-type": "text/html" },
      });
    }
    if (pathname === "/connect") {
      const { cookies } = await (person ??= signIn());
      const headers = new Headers({ "content-type": "text/html" });
      for (const [key, value] of cookies) {
        headers.append("set-cookie", `${key}=${value}; Path=/; HttpOnly; SameSite=Lax`);
      }
      return new Response(Bun.file(`${web}/index.html`), { headers });
    }
    const file = Bun.file(web + pathname);
    if (!pathname.includes("..") && (await file.exists())) return new Response(file);
    return new Response("Not found", { status: 404 });
  },
});

const stop = () => {
  api.kill("SIGTERM");
  void page.stop(true);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await api.exited;
void page.stop(true);
