// Makes dist/cli.js, one file with everything in it, and next to it the license
// of each package from elsewhere that ended up in that file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const folders = new Set<string>();

const result = await Bun.build({
  entrypoints: [join(root, "src/cli.ts")],
  target: "node",
  outdir: join(root, "dist"),
  metafile: true,
});
if (!result.success) throw new AggregateError(result.logs, "The build failed");

for (const input of Object.keys(result.metafile!.inputs)) {
  if (!input.includes("node_modules/")) continue;
  let folder = dirname(join(process.cwd(), input));
  // A package can hold a smaller package.json without a name, only for its module type.
  while (!existsSync(join(folder, "package.json")) || !read(folder).name) folder = dirname(folder);
  folders.add(folder);
}

function read(folder: string): { name?: string; version?: string; license?: string } {
  return JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
}

const texts = [...folders].toSorted().map((folder) => {
  const { name, version, license } = read(folder);
  const file = readdirSync(folder).find((entry) => /^licen[sc]e(\.|$)/i.test(entry));
  if (!file) throw new Error(`${name} is in the bundle and has no license file`);
  return `${name} ${version} (${license})\n\n${readFileSync(join(folder, file), "utf8").trim()}\n`;
});
await Bun.write(
  join(root, "dist/third-party-licenses.txt"),
  `cli.js contains code from these packages.\n\n${texts.join(`\n${"-".repeat(72)}\n\n`)}`,
);
console.log(`dist/cli.js, with ${texts.length} license text(s) from other packages`);
