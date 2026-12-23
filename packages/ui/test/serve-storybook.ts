// Serves the built Storybook for the browser tests. Run `bun run build` first.
const root = new URL("../storybook-static/", import.meta.url);
if (!(await Bun.file(new URL("index.json", root)).exists())) {
  console.error("Build the Storybook first: bun run build");
  process.exit(1);
}
Bun.serve({
  hostname: "127.0.0.1",
  port: 4607,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const file = Bun.file(new URL(`.${pathname}`, root));
    return (await file.exists()) ? new Response(file) : new Response("Not found", { status: 404 });
  },
});
