// Stands in for healthchecks.io: it remembers every sign of life.
const seen: { path: string; body: string }[] = [];

Bun.serve({
  port: 8000,
  fetch: async (request) => {
    const { pathname, search } = new URL(request.url);
    if (request.method === "GET") return Response.json(seen);
    seen.push({ path: pathname + search, body: await request.text() });
    return new Response("OK");
  },
});
