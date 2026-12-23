import { describe, expect, test } from "bun:test";
import { buildOpenApi } from "../src/openapi.ts";
import {
  actionNameSchema,
  actionSchema,
  captureSchema,
  cutText,
  nextStatus,
  possibleActions,
  refusal,
  reportStatusSchema,
  visibleText,
} from "../src/index.ts";
import { sampleCapture } from "../src/samples.ts";

const person = { viaToken: false, isQa: true, canWork: true, isAssignee: true, isAdmin: false };
const agent = { ...person, viaToken: true };

describe("status", () => {
  test("runs from open to confirmed, and back when it still breaks", () => {
    expect(nextStatus("open", "accept")).toBe("in_progress");
    expect(nextStatus("in_progress", "hand_over")).toBe("fix_ready");
    expect(nextStatus("fix_ready", "confirm")).toBe("confirmed");
    expect(nextStatus("fix_ready", "still_broken")).toBe("open");
    expect(nextStatus("fix_ready", "cannot_check")).toBe("open");
  });

  test("nobody can confirm a fix that was not handed over", () => {
    for (const status of reportStatusSchema.options) {
      expect(nextStatus(status, "confirm") !== undefined).toBe(status === "fix_ready");
    }
  });

  test("a token never gets a QA action, in any status", () => {
    const allowed = reportStatusSchema.options.flatMap((status) =>
      possibleActions(status, agent, 0),
    );
    expect([...new Set(allowed)].toSorted()).toEqual([
      "accept",
      "assign",
      "hand_back",
      "hand_over",
    ]);
  });

  test("a member without the QA role gets no QA action either", () => {
    expect(possibleActions("fix_ready", { ...person, isQa: false }, 0)).toEqual([]);
  });

  test("after three failed fixes, only a person can start the next one", () => {
    expect(refusal("accept", agent, 2)).toBeUndefined();
    expect(refusal("accept", agent, 3)).toBe("needs_person");
    expect(refusal("accept", person, 3)).toBeUndefined();
  });

  test("only the assignee hands over, and an admin can free a stuck report", () => {
    const other = { ...person, isAssignee: false };
    expect(refusal("hand_over", { ...other, isAdmin: true }, 0)).toBe("assignee_only");
    expect(refusal("hand_back", other, 0)).toBe("assignee_only");
    expect(refusal("hand_back", { ...other, isAdmin: true }, 0)).toBeUndefined();
    expect(refusal("hand_back", { ...other, isAdmin: true, viaToken: true }, 0)).toBe(
      "assignee_only",
    );
  });

  test("a read-only token gets nothing", () => {
    for (const action of actionNameSchema.options) {
      expect(refusal(action, { ...agent, canWork: false }, 0)).toBeDefined();
    }
  });
});

describe("text", () => {
  test("shows hidden characters", () => {
    expect(visibleText("a\u202eb\u200bc\u{e0041}d\u001b[31m")).toBe(
      "a\ufffdb\ufffdc\ufffdd\ufffd[31m",
    );
    expect(visibleText("one\r\ntwo\tthree")).toBe("one\ntwo\tthree");
  });

  test("never cuts an emoji in half", () => {
    expect(cutText("ab😀", 3)).toEqual({ text: "ab", truncated: true });
    expect(cutText("ab😀", 4)).toEqual({ text: "ab😀", truncated: false });
  });
});

describe("capture", () => {
  test("accepts the sample", () => {
    expect(captureSchema.parse(sampleCapture).steps).toHaveLength(4);
  });

  test("refuses a typed value that is not masked", () => {
    const steps = [{ t_ms: 1, action: "type" as const, value: "hunter2" }];
    expect(captureSchema.safeParse({ ...sampleCapture, steps }).success).toBe(false);
  });

  test("needs a screenshot or steps", () => {
    expect(captureSchema.safeParse({ ...sampleCapture, steps: [] }).success).toBe(false);
  });

  test("ignores fields that it does not know", () => {
    expect(captureSchema.parse({ ...sampleCapture, future: 1 })).not.toHaveProperty("future");
  });

  test("cleans text from the page", () => {
    const logs = [{ t_ms: 1, kind: "log" as const, text: `\u001b]0;x\u0007${"a".repeat(600)}` }];
    const [log] = captureSchema.parse({ ...sampleCapture, logs }).logs;
    expect(log?.text).toHaveLength(500);
    expect(log?.text).not.toContain("\u001b");
  });
});

describe("handover", () => {
  const base = {
    commit: "abc1234",
    note: "Keep the discount",
    before: { kind: "capture", capture_id: "cap_1" },
    after: { kind: "files", file_ids: ["ast_1"] },
  };
  const accepts = (change: object) =>
    actionSchema.safeParse({ action: "hand_over", handover: { ...base, ...change } }).success;

  test("takes a capture, files or a reason on each side", () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ before: { kind: "none", reason: "Only happened on staging" } })).toBe(true);
    expect(accepts({ before: undefined })).toBe(false);
    expect(accepts({ after: { kind: "none", reason: " " } })).toBe(false);
  });

  test("needs a commit or a pull request", () => {
    expect(accepts({ commit: undefined })).toBe(false);
  });

  test("refuses links that are not web addresses", () => {
    expect(accepts({ test_url: "javascript:alert(1)" })).toBe(false);
    expect(accepts({ test_url: "http://staging:3000/orders" })).toBe(true);
  });
});

test("openapi.json is up to date", async () => {
  const committed = await Bun.file(new URL("../openapi.json", import.meta.url)).json();
  // Run `bun run generate` when this fails.
  expect(JSON.parse(JSON.stringify(buildOpenApi()))).toEqual(committed);
});
