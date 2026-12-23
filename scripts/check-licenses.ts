// Apache-2.0 packages may not use AGPL-3.0 ones. The other way round is fine.
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const ALLOWED = new Set(["AGPL-3.0-only", "Apache-2.0"]);

interface Manifest {
  name: string;
  license?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const packages: { folder: string; manifest: Manifest }[] = [];
for (const group of ["apps", "packages"]) {
  for (const name of await readdir(`${root}${group}`)) {
    const file = Bun.file(`${root}${group}/${name}/package.json`);
    if (await file.exists())
      packages.push({ folder: `${group}/${name}`, manifest: await file.json() });
  }
}
const licenseOf = new Map(packages.map(({ manifest }) => [manifest.name, manifest.license]));

const problems: string[] = [];
for (const { folder, manifest } of packages) {
  if (!ALLOWED.has(manifest.license ?? "")) {
    problems.push(`${folder}/package.json needs a license: ${[...ALLOWED].join(" or ")}`);
  }
  if (manifest.license !== "Apache-2.0") continue;

  if (!(await Bun.file(`${root}${folder}/LICENSE`).exists())) {
    problems.push(`${folder} is Apache-2.0 and needs its own LICENSE file`);
  }
  const used = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  };
  for (const name of Object.keys(used)) {
    if (licenseOf.get(name)?.startsWith("AGPL")) {
      problems.push(`${folder} is Apache-2.0 and may not use ${name}`);
    }
  }
  // An import can also skip package.json, with a path out of the folder.
  for await (const path of new Bun.Glob("{src,scripts}/**/*.{ts,tsx}").scan(`${root}${folder}`)) {
    const text = await Bun.file(`${root}${folder}/${path}`).text();
    for (const [, target] of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const outside =
        target!.startsWith(".") &&
        !new URL(target!, `file:///${folder}/${path}`).pathname.startsWith(`/${folder}/`);
      const agpl = [...licenseOf].some(
        ([name, license]) =>
          license?.startsWith("AGPL") && (target === name || target!.startsWith(`${name}/`)),
      );
      if (outside || agpl) problems.push(`${folder}/${path} may not import ${target}`);
    }
  }
}

for (const problem of problems) console.error(`FAIL: ${problem}`);
process.exit(problems.length > 0 ? 1 : 0);
