// Writes openapi.json and the client from the route definitions.
import { fileURLToPath } from "node:url";
import { generate } from "orval";
import { buildOpenApi } from "../src/openapi.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
await Bun.write(`${root}openapi.json`, `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
await generate({
  input: { target: `${root}openapi.json` },
  output: {
    target: `${root}src/client/generated.ts`,
    client: "fetch",
    mode: "single",
    clean: false,
    override: {
      mutator: { path: `${root}src/client/request.ts`, name: "request" },
      fetch: { includeHttpResponseReturnType: false },
    },
  },
});
