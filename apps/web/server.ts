// Serves the built app. The API answers on the same address, under /api.
import { fileURLToPath } from "node:url";
import { securityHeaders } from "./security-headers.ts";

/** Every file is read once at the start, so a request can never reach anything else. */
export async function createHandler(folder: string, env: Record<string, string | undefined>) {
  const storage = env["S3_ENDPOINT"];
  if (!storage) throw new Error("S3_ENDPOINT is missing");
  const common = {
    ...securityHeaders(new URL(storage).origin),
    ...(env["APP_ENV"] !== "development" && { "strict-transport-security": "max-age=31536000" }),
  };
  const files = new Map<string, { body: ArrayBuffer; headers: Record<string, string> }>();
  for await (const path of new Bun.Glob("**/*").scan(folder)) {
    const file = Bun.file(`${folder}/${path}`);
    // The build puts a hash of the content into the name of everything in here.
    const cache = path.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    files.set(`/${path}`, {
      body: await file.arrayBuffer(),
      headers: { ...common, "content-type": file.type, "cache-control": cache },
    });
  }
  const page = files.get("/index.html");
  if (!page) throw new Error("The app is not built");

  const answer = (status: number, text: string) =>
    new Response(text, { status, headers: { ...common, "cache-control": "no-store" } });
  return (request: Request): Response => {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return answer(405, "Not allowed");
    // The proxy sends these to the API. A page instead would only hide the mistake.
    if (/^\/api(\/|$)/.test(pathname)) return answer(502, "The proxy does not reach the API");
    const isPage = !pathname.startsWith("/assets/");
    const found = files.get(pathname) ?? (isPage ? page : undefined);
    if (!found) return answer(404, "Not found");
    return new Response(found.body, { headers: found.headers });
  };
}

if (import.meta.main) {
  const handler = await createHandler(fileURLToPath(new URL("dist", import.meta.url)), process.env);
  const server = Bun.serve({ port: process.env["PORT"] ?? 4600, fetch: handler });
  console.log(JSON.stringify({ level: "info", what: "started", part: "web", port: server.port }));
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => void server.stop().then(() => process.exit(0)));
  }
}
