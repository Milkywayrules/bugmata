import { describe, expect, test } from "bun:test";
import type { Step } from "../src/capture.ts";
import type { Report } from "../src/report.ts";
import { sampleCapture } from "../src/samples.ts";
import { draftTest } from "../src/test-draft.ts";

const report = (
  change: { page?: object; qa?: object; environment?: object; missing?: object[] } = {},
) =>
  ({
    report: { number: 42 },
    environment: { ...sampleCapture.environment, ...change.environment },
    missing: change.missing ?? [],
    untrusted: {
      qa: { title: "Clear order fails", expected: "It is empty", actual: "It stays", ...change.qa },
      page: { url: "https://shop.example/orders", title: "Orders", ...change.page },
    },
  }) as unknown as Report;
const step = (fields: Partial<Step>) => ({ t_ms: 0, action: "click", ...fields }) as Step;
const draft = (...steps: Partial<Step>[]) => draftTest(report(), steps.map(step)).text;
const javascript = new Bun.Transpiler({ loader: "ts" });

/** Runs a draft with a page that only writes down what is asked of it. */
async function run(text: string): Promise<{ calls: string[]; error: string; tests: number }> {
  const calls: string[] = [];
  const page: object = new Proxy(() => {}, {
    get: (_, name) => {
      if (name === "then") return undefined;
      if (name === "keyboard") return page;
      return (...given: unknown[]) => {
        calls.push(`${String(name)} ${JSON.stringify(given)}`);
        return page;
      };
    },
  });
  let error = "";
  let body: ((fixtures: object) => Promise<void>) | undefined;
  let tests = 0;
  const define = Object.assign(
    (_: string, given: typeof body) => {
      tests += 1;
      body = given;
    },
    { use: () => {} },
  );
  const code = javascript.transformSync(text.replace(/^import .*$/m, ""));
  // oxlint-disable-next-line no-new-func
  new Function("test", "expect", "process", code)(define, expect, {
    env: { APP_URL: "http://my.test" },
  });
  await body?.({ page }).catch((reason: Error) => {
    error = reason.message;
  });
  return { calls, error, tests };
}

test("the sample becomes a test that stops at the hidden value", async () => {
  const made = draftTest(report(), sampleCapture.steps as Step[]);
  expect(made.file_name).toBe("usetarsee-42.spec.ts");
  expect(made.to_fill_in).toBe(2);
  expect(made.text).toContain("viewport: { width: 1280, height: 800 }");
  expect(made.text).toContain('timezoneId: "UTC"');
  const { calls, error } = await run(made.text);
  expect(calls[0]).toBe('goto ["http://my.test/orders"]');
  expect(error).toContain('test data for the textbox "Coupon", 6 key presses');
});

test("a draft without hidden values still stops at the final check", async () => {
  const { calls, error } = await run(draft({ role: "button", name: "Pay" }));
  expect(calls.slice(-2)).toEqual(['getByRole ["button",{"name":"Pay","exact":true}]', "click []"]);
  expect(error).toContain("passes when Expected happens");
});

describe("text from a report cannot become code", () => {
  const attack = `"); globalThis.hacked = true; //\u2028globalThis.hacked = true;\nglobalThis.hacked = true; \`\${globalThis.hacked = true}\` */ \\`;
  const odd = attack as never;
  const everywhere = [
    ...(
      [
        "navigate",
        "click",
        "type",
        "select",
        "check",
        "key",
        "scroll",
        "drag",
        "upload",
        "new_tab",
      ] as const
    ).flatMap((action) => [
      step({
        action,
        role: attack,
        name: attack,
        url: attack,
        chosen: attack,
        key: odd,
        nth: odd,
        of: odd,
        keystrokes: odd,
        checked: odd,
      }),
      step({ action, name: attack, url: `http://${attack}` }),
      step({ action, role: "listitem", name: `[masked] ${attack}`, at: [odd, odd] }),
    ]),
    step({ action: odd }),
  ];
  const texts = everywhere.map(
    (each) =>
      draftTest(
        report({
          qa: { title: attack, expected: attack, actual: attack },
          page: { url: attack },
          environment: {
            browser: attack,
            timezone: attack,
            language: attack,
            viewport: [odd, odd],
          },
          missing: [{ what: attack, why: attack }],
        }),
        // The first step gives the address, so the attack comes second.
        [step({ action: "navigate", url: attack }), each],
      ).text,
  );

  test.each(texts.map((text, index) => [index, text] as const))("step %d", async (_, text) => {
    // With every gap filled in, so that the whole test runs.
    const { tests, error } = await run(text.replace(/throw new Error\(`Fill in.*/, 'return "x";'));
    expect(error).toBe("");
    expect(tests).toBe(1);
    expect((globalThis as { hacked?: boolean }).hacked).toBeUndefined();
  });
});

describe("steps", () => {
  test("two quick clicks on one element are a double click", () => {
    const pay = { role: "button", name: "Pay" };
    expect(draft(pay, { ...pay, t_ms: 120 })).toContain(".dblclick()");
    expect(draft(pay, { ...pay, t_ms: 900 })).not.toContain(".dblclick()");
    expect(draft(pay, { ...pay, name: "Undo", t_ms: 120 })).not.toContain(".dblclick()");
  });

  test("keep which of several equal elements it was, and the pace of typing", () => {
    expect(draft({ role: "button", name: "Details", nth: 2, of: 5 })).toContain(".nth(1).click()");
    expect(
      draft({ action: "type", role: "searchbox", name: "Search", keystrokes: 4, until_ms: 400 }),
    ).toContain("{ delay: 100 }");
  });

  test("a name with a gap is not used to find an element", () => {
    for (const name of ["Open [masked]", "A very long na…"]) {
      expect(draft({ role: "button", name })).toContain("page.locator(fillIn(");
    }
    expect(draft({ role: "button", name_removed: true, at: [12, 30] })).toContain(
      "a selector for the button with a name that QA hid, which was at 12, 30 in the window",
    );
  });

  test("an option and a key are only there when the report names them", () => {
    const sort = { action: "select", role: "combobox", name: "Sort by" } as const;
    expect(draft({ ...sort, value: "[masked]" })).toContain('fillIn("the option to choose');
    expect(draft({ ...sort, chosen: "Highest total" })).toContain('{ label: "Highest total" }');
    expect(draft({ action: "key", key: "Escape" })).toContain('press("Escape")');
    expect(draft({ action: "key" })).toContain('press(fillIn("the key');
  });

  test("a page change is a comment, because it can be the bug", () => {
    const text = draft({ role: "button", name: "Save" }, { action: "navigate", url: "/lost" });
    expect(text).toContain("// | The page went to: /lost");
    expect(text).not.toContain("waitForURL");
  });
});

describe("what the report does not have", () => {
  test("a masked address has to be filled in, and the site is never used", () => {
    const { text } = draftTest(
      report({ page: { url: "https://shop.example/a?order=[masked]" } }),
      [],
    );
    expect(text).toContain("page.goto(new URL(fillIn(");
    expect(draft()).not.toContain("shop.example");
    const sneaky = report({ page: { url: "https://shop.example//evil.example/a" } });
    expect(draftTest(sneaky, []).text).toContain('new URL("/evil.example/a", app)');
  });

  test("steps that were not recorded, or that QA removed", () => {
    const missing = [{ what: "steps", why: "removed_by_qa", count: 2 }];
    expect(draftTest(report({ missing }), []).text).toContain("steps that are missing");
    expect(draftTest(report(), null).text).toContain("because they were not recorded");
  });

  test("an unknown time zone or language is left out", () => {
    const environment = { timezone: "Etc/Unknown", language: "und" };
    const { text } = draftTest(report({ environment }), []);
    expect(text).not.toContain("timezoneId");
    expect(text).not.toContain("locale");
  });
});
