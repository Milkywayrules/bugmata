import { describe, expect, test } from "bun:test";
import { buildOpenApi } from "../src/openapi.ts";
import {
  actionNameSchema,
  actionSchema,
  captureSchema,
  cutText,
  maskAddress,
  mediaTypeOf,
  nextStatus,
  possibleActions,
  refusal,
  reportStatusSchema,
  visibleText,
} from "../src/index.ts";
import { sampleCapture, sampleScreenshot } from "../src/samples.ts";

const person = { viaToken: false, isQa: true, canWork: true, isAssignee: true, isAdmin: false };
const fresh = { stillBrokenCount: 0, attemptAllowed: false, closeProposed: false };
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
      possibleActions(status, agent, fresh),
    );
    expect([...new Set(allowed)].toSorted()).toEqual([
      "accept",
      "assign",
      "hand_back",
      "hand_over",
    ]);
  });

  test("a member without the QA role gets no QA action either", () => {
    expect(possibleActions("fix_ready", { ...person, isQa: false }, fresh)).toEqual([]);
  });

  test("after three failed fixes, a person has to allow the next one", () => {
    const stuck = { ...fresh, stillBrokenCount: 3 };
    expect(refusal("accept", agent, { ...fresh, stillBrokenCount: 2 })).toBeUndefined();
    expect(refusal("accept", agent, stuck)).toBe("attempt_limit");
    expect(refusal("accept", person, stuck)).toBe("attempt_limit");
    expect(refusal("accept", agent, { ...stuck, attemptAllowed: true })).toBeUndefined();
    expect(refusal("allow_attempt", agent, stuck)).toBe("person_only");
    expect(refusal("allow_attempt", person, stuck)).toBeUndefined();
    expect(refusal("allow_attempt", person, fresh)).toBe("nothing_to_allow");
  });

  test("nobody accepts while QA has to answer a proposal to close", () => {
    const proposed = { ...fresh, closeProposed: true };
    expect(possibleActions("open", person, proposed)).toEqual(["assign", "close", "decline_close"]);
    expect(refusal("decline_close", person, fresh)).toBe("nothing_proposed");
  });

  test("only the assignee hands over, and an admin can free a stuck report", () => {
    const other = { ...person, isAssignee: false };
    expect(refusal("hand_over", { ...other, isAdmin: true }, fresh)).toBe("assignee_only");
    expect(refusal("hand_back", other, fresh)).toBe("assignee_only");
    expect(refusal("hand_back", { ...other, isAdmin: true }, fresh)).toBeUndefined();
    expect(refusal("hand_back", { ...other, isAdmin: true, viaToken: true }, fresh)).toBe(
      "assignee_only",
    );
  });

  test("a read-only token gets nothing", () => {
    for (const action of actionNameSchema.options) {
      expect(refusal(action, { ...agent, canWork: false }, fresh)).toBeDefined();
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

  test("masks what can carry a secret in an address", () => {
    const cases = {
      "https://a.example/x?token=abc&empty=&bare#access=1":
        "https://a.example/x?token=[masked]&empty=&[masked]#[masked]",
      "https://ana:pw@a.example/x": "https://[masked]@a.example/x",
      "/orders?q=a?b=c": "/orders?q=[masked]",
      "data:text/html,secret": "data:[masked]",
      "https://a.example/orders/42": "https://a.example/orders/42",
    };
    for (const [address, masked] of Object.entries(cases)) {
      expect(maskAddress(address)).toBe(masked);
      expect(maskAddress(masked)).toBe(masked);
    }
  });

  test("never cuts an emoji in half", () => {
    expect(cutText("ab😀", 3)).toEqual({ text: "ab", truncated: true });
    expect(cutText("ab😀", 4)).toEqual({ text: "ab😀", truncated: false });
  });
});

const acceptsCapture = (capture: object) => captureSchema.safeParse(capture).success;
const typeOf = (text: string) => mediaTypeOf(Uint8Array.from(text, (c) => c.charCodeAt(0)));

describe("capture", () => {
  test("accepts the sample", () => {
    expect(captureSchema.parse(sampleCapture).steps).toHaveLength(4);
  });

  test("refuses a typed value that is not masked", () => {
    const steps = [{ t_ms: 1, action: "type" as const, value: "hunter2" }];
    expect(captureSchema.safeParse({ ...sampleCapture, steps }).success).toBe(false);
  });

  test("a list is empty or not recorded, never in doubt", () => {
    expect(acceptsCapture(sampleScreenshot)).toBe(true);
    expect(acceptsCapture({ ...sampleScreenshot, steps: [] })).toBe(false);
    expect(acceptsCapture({ ...sampleScreenshot, assets: [] })).toBe(false);
    expect(acceptsCapture({ ...sampleCapture, network: null })).toBe(false);
    expect(acceptsCapture({ ...sampleCapture, network: [] })).toBe(true);
  });

  test("knows a file by its content", () => {
    expect(typeOf("\x89PNG\r\n\x1a\n....")).toBe("image/png");
    expect(typeOf("RIFF....WEBPVP8 ")).toBe("image/webp");
    expect(typeOf("\x00\x00\x00\x20ftypisom")).toBe("video/mp4");
    expect(typeOf("<svg onload=alert(1)>")).toBeUndefined();
    expect(typeOf("")).toBeUndefined();
  });

  test("needs a screenshot or steps", () => {
    expect(captureSchema.safeParse({ ...sampleCapture, steps: [] }).success).toBe(false);
  });

  test("ignores fields that it does not know", () => {
    expect(captureSchema.parse({ ...sampleCapture, future: 1 })).not.toHaveProperty("future");
  });

  test("cleans text from the page", () => {
    const logs = [{ t_ms: 1, kind: "log" as const, text: `\u001b]0;x\u0007${"a".repeat(600)}` }];
    const [log] = captureSchema.parse({ ...sampleCapture, logs }).logs ?? [];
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
