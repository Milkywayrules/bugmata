import { OpenAPIHono } from "@hono/zod-openapi";
import { API_PREFIX } from "@usetarsee/contract/routes";
import openApi from "@usetarsee/contract/openapi.json" with { type: "json" };
import { sql } from "drizzle-orm";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { secureHeaders } from "hono/secure-headers";
import { type AppEnv, identify, requireActor } from "./actor.ts";
import { AUTH_PATH } from "./auth.ts";
import { Failure } from "./failure.ts";
import { accountRoutes } from "./routes/account.ts";
import { connectionRoutes } from "./routes/connections.ts";
import { reportRoutes } from "./routes/reports.ts";
import { workspaceRoutes } from "./routes/workspaces.ts";
import type { Services } from "./services.ts";

// A full capture is about 5,000 steps, 5,000 requests and 5,000 log entries.
const largeBody = limitBody(25 * 1024 * 1024);
const smallBody = limitBody(256 * 1024);

function limitBody(maxSize: number) {
  return bodyLimit({
    maxSize,
    onError: () => {
      throw new Failure("too_large", "This request is too large.");
    },
  });
}

const CAPTURE_PATH = new RegExp(`^${API_PREFIX}/(projects/[^/]+/reports|reports/[^/]+/captures)$`);
const isCapture = (request: { method: string; path: string }) =>
  request.method === "POST" && CAPTURE_PATH.test(request.path);

const OPEN_TO_ALL = new Set(
  ["/openapi.json", "/meta", "/connections/token"].map((path) => API_PREFIX + path),
);

// What PostgreSQL answers to a zero byte, in text and in JSON.
const ZERO_BYTE = new Set(["22021", "22P05"]);

type Log = (entry: Record<string, unknown>) => void;
const toStdout: Log = (entry) => console.log(JSON.stringify(entry));

export function createApp(services: Services, log: Log = toStdout) {
  const { auth, config, db } = services;
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result) => {
      if (result.success) return;
      const fields = result.error.issues
        .slice(0, 20)
        .map((issue) => ({ path: issue.path.join("."), message: issue.message }));
      throw new Failure("invalid_request", "Something in this request is not right.", fields);
    },
  });

  app.use(async (c, next) => {
    const started = performance.now();
    c.set("requestId", crypto.randomUUID());
    c.header("x-request-id", c.get("requestId"));
    c.header("cache-control", "no-store");
    await next();
    // The route pattern, never the address, which can hold ids or typed values.
    log({
      level: c.res.status >= 500 ? "error" : "info",
      what: "request",
      id: c.get("requestId"),
      method: c.req.method,
      route: routePath(c, -1),
      status: c.res.status,
      ms: Math.round(performance.now() - started),
    });
  });
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      crossOriginResourcePolicy: "same-origin",
      // Only the proxy in front knows whether this site is always on https.
      strictTransportSecurity: false,
    }),
  );
  // Reading a body costs memory, so a large one has to wait until we know who sends it.
  app.use((c, next) => (isCapture(c.req) ? next() : smallBody(c, next)));

  app.onError((error, c) => {
    if (error instanceof Failure) return c.json(error.body, error.status);
    if (error instanceof HTTPException && error.status < 500) {
      const failure = new Failure("invalid_request", "This request could not be read.");
      return c.json(failure.body, failure.status);
    }
    // Drizzle puts the values of a query into the message, so log its cause.
    const cause = error.cause instanceof Error ? error.cause : error;
    if (ZERO_BYTE.has(String((cause as { code?: unknown }).code))) {
      const failure = new Failure("invalid_request", "This request holds a character we refuse.");
      return c.json(failure.body, failure.status);
    }
    log({
      level: "error",
      what: "crash",
      id: c.get("requestId"),
      message: cause.message,
      stack: cause.stack,
    });
    const failure = new Failure(
      "internal",
      `Something went wrong on our side. Mention ${c.get("requestId")} when you report it.`,
    );
    return c.json(failure.body, failure.status);
  });
  app.notFound((c) => {
    const failure = new Failure("not_found", "There is nothing at this address.");
    return c.json(failure.body, failure.status);
  });

  app.get("/api/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.json({ ok: true });
  });

  app.on(["GET", "POST"], `${AUTH_PATH}/*`, (c) =>
    auth.isOpen(c.req.path) ? auth.handle(c.req.raw) : c.notFound(),
  );

  app.use(`${API_PREFIX}/*`, identify(db, auth, config.PUBLIC_URL));
  app.use(`${API_PREFIX}/*`, async (c, next) => {
    if (!OPEN_TO_ALL.has(c.req.path)) await requireActor(c);
    return isCapture(c.req) ? largeBody(c, next) : next();
  });
  app.get(`${API_PREFIX}/openapi.json`, (c) => c.json(openApi));
  const versioned = app.basePath(API_PREFIX);
  accountRoutes(versioned, services);
  workspaceRoutes(versioned, services);
  connectionRoutes(versioned, services);
  reportRoutes(versioned, services);
  return app;
}
