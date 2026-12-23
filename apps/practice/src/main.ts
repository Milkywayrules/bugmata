import { parseArgs } from "node:util";
import { parseFixed } from "./bugs.ts";
import { buildName, createPracticeServer, listen } from "./server.ts";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4700" },
    host: { type: "string", default: "127.0.0.1" },
    fixed: { type: "string", default: "none" },
  },
});
const fixed = parseFixed(values.fixed);
const url = await listen(createPracticeServer({ fixed }), Number(values.port), values.host);
console.log(`Practice app: ${url} (${buildName(fixed)})`);
