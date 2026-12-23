import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const agent = ".claude/agents/vera.md";
const roster = "crew/roster.json";

// Runs the check on a copy of the crew after one change.
function check(change, { rebuild = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "crew-"));
  try {
    cpSync(join(repo, "crew"), join(root, "crew"), { recursive: true });
    const run = (...args) =>
      spawnSync(process.execPath, [join(repo, "scripts/build-crew.mjs"), ...args], {
        env: { ...process.env, CREW_ROOT: root },
        encoding: "utf8",
      });
    assert.equal(run().status, 0);
    change({
      path: (file) => join(root, file),
      edit: (file, from, to) => {
        const text = readFileSync(join(root, file), "utf8");
        assert.ok(text.includes(from), `${file} has no ${from}`);
        writeFileSync(join(root, file), text.replace(from, to));
      },
    });
    if (rebuild) run();
    return run("--check");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rejects = (name, change, message, options) =>
  test(name, () => {
    const result = check(change, options);
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
  });

test("accepts files that match their parts", () => {
  assert.equal(check(() => {}).status, 0);
});

test("a rebuild removes the file of a member who left", () => {
  const drop = ({ edit }) => edit(roster, /  "nara".*\n/.exec(readFileSync(join(repo, roster), "utf8"))[0], "");
  const dropAndFixComma = (tools) => {
    drop(tools);
    tools.edit(roster, '"skeptical"]},\n}', '"skeptical"]}\n}');
  };
  assert.equal(check(dropAndFixComma, { rebuild: true }).status, 0);
  assert.match(check(dropAndFixComma).stderr, /nara\.md was not built/);
});

rejects("an edited built file", ({ edit }) => edit(agent, "Never", "Always"), /vera\.md does not match/);
rejects("a missing built file", ({ path }) => rmSync(path(agent)), /vera\.md does not match/);
rejects("a changed part", ({ edit }) => edit("crew/shared.md", "data", "advice"), /does not match/);
rejects("a planted file", ({ path }) => writeFileSync(path(".claude/agents/zzz.md"), "---\nname: vera\n---\n"), /zzz\.md was not built/);
rejects(
  "a planted file in a subfolder",
  ({ path }) => {
    mkdirSync(path(".claude/agents/sub"));
    writeFileSync(path(".claude/agents/sub/vera.md"), "---\nname: vera\n---\n");
  },
  /vera\.md was not built/,
);
rejects("an unknown field", ({ edit }) => edit(roster, '"team": "Guard"', '"taem": "Guard"'), /unknown field "taem"/, { rebuild: true });
rejects("a member listed twice", ({ edit }) => edit(roster, '"zed":', '"vera":'), /lists "vera" twice/, { rebuild: true });
rejects("no personality", ({ edit }) => edit(roster, '["direct", "curious"]', "[]"), /at least one personality/, { rebuild: true });
rejects("an unknown personality", ({ edit }) => edit(roster, '"dry"', '"silly"'), /silly\.md does not exist/, { rebuild: true });
rejects("an empty personality", ({ path }) => writeFileSync(path("crew/personalities/dry.md"), "\n"), /dry\.md is empty/, { rebuild: true });
rejects("an unknown tool", ({ edit }) => edit("crew/roles/code-reviewer.md", "Grep", "Grpe"), /unknown tool "Grpe"/, { rebuild: true });
