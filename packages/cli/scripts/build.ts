// Makes dist/cli.js, one file with everything in it, and next to it the license
// of each package from elsewhere that ended up in that file.
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const folders = new Set<string>();

// The output holds paths from the current folder, so it must always be this one.
process.chdir(root);
rmSync("dist", { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: ["src/cli.ts"],
  target: "node",
  metafile: true,
});
if (!result.success) throw new AggregateError(result.logs, "The build failed");

for (const input of Object.keys(result.metafile!.inputs)) {
  if (!/node_modules[\\/]/.test(input)) continue;
  let folder = dirname(join(root, input));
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
  // Apache-2.0 asks to pass on a NOTICE too. Nothing here has one yet.
  if (readdirSync(folder).some((entry) => /^notice(\.|$)/i.test(entry))) {
    throw new Error(`${name} has a NOTICE file. Add it to this script`);
  }
  return `${name} ${version} (${license})\n\n${readFileSync(join(folder, file), "utf8").trim()}\n`;
});
// Last, so that a problem above leaves nothing to pack.
await Bun.write("dist/cli.js", result.outputs[0]!);
chmodSync("dist/cli.js", 0o755);
await Bun.write(
  "dist/third-party-licenses.txt",
  `cli.js contains code from these packages.\n\n${texts.join(`\n${"-".repeat(72)}\n\n`)}`,
);
console.log(`dist/cli.js, with ${texts.length} license text(s) from other packages`);
