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
  expect(error).toContain('test data for the textbox "Coupon"');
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
    const { tests, error } = await run(text.replace(/throw new Error\(`Fill in .*/, 'return "x";'));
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
    const details = draft({ role: "button", name: "Details", nth: 2, of: 5 });
    expect(details).toContain(".nth(1).click()");
    expect(details).toContain("// QA used number 2 of 5 like this:");
    expect(
      draft({ action: "type", role: "searchbox", name: "Search", keystrokes: 4, until_ms: 400 }),
    ).toContain("{ delay: 100 }");
  });

  test("a field that QA left empty is emptied", () => {
    const filter = { action: "type", role: "textbox", name: "Filter", left_empty: true } as const;
    const typed = draft({ ...filter, keystrokes: 15 });
    expect(typed).toContain(".pressSequentially(");
    expect(typed.indexOf('.press("Backspace")')).toBeGreaterThan(typed.indexOf("pressSeq"));
    const deleted = draft({ ...filter, keystrokes: 1 });
    expect(deleted).not.toContain(".pressSequentially(");
    expect(deleted).toContain('.press("Backspace")');
    expect(draft({ ...filter, left_empty: undefined })).not.toContain("Backspace");
  });

  test("a name with a gap is not used to find an element", () => {
    for (const name of ["Open [masked]", "A very long na…", "Turned \u202e around"]) {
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

  test("a page change right after a click is a comment, because it can be the bug", () => {
    const text = draft({ role: "button", name: "Save" }, { action: "navigate", url: "/lost" });
    expect(text).toContain('// | The page went to: "/lost"');
    expect(text).not.toContain("page.goBack()");
  });

  test("a page change that no step caused stops the test", () => {
    const save = { role: "button", name: "Save" };
    const go = { action: "navigate", url: "/lost" } as const;
    expect(draft(go)).toContain('await open("/orders");');
    expect(draft(go)).toContain("page.goBack()");
    expect(draft(save, { ...go, t_ms: 2500 })).toContain("page.goBack()");
    // Back, after looking around on the page that the click opened.
    const back = { ...go, url: "https://shop.example/orders", t_ms: 900 };
    expect(draft(save, { ...go, t_ms: 100 }, back)).toContain("page.goBack()");
    const open = { ...go, t_ms: 100 };
    const text = draft(save, open, { action: "scroll", t_ms: 300 }, back);
    expect(text).toContain("page.goBack()");
    // A reload, also when it comes quickly.
    expect(draft(save, { ...go, url: "https://shop.example/orders" })).toContain("page.goBack()");
  });

  test("a key goes to its own element, and to the page without one", () => {
    const key = { action: "key", key: "Enter" } as const;
    expect(draft({ ...key, role: "textbox", name: "Title" })).toContain(
      'field("Title").press("Enter")',
    );
    expect(draft(key)).toContain('page.keyboard.press("Enter")');
  });

  test("an element whose role takes no name from its text is found by that text", () => {
    expect(draft({ role: "listitem", name: "Aceh beans" })).toContain(
      '.or(page.getByRole("listitem").filter({ hasText: "Aceh beans" })).click()',
    );
  });

  test("a pause and a new tab stop the test, and the reader learns what else to watch for", () => {
    expect(draftTest(report(), [step({ action: "paused" })]).to_fill_in).toBe(2);
    expect(draftTest(report(), [step({ action: "new_tab" })]).to_fill_in).toBe(2);
    expect(draft()).toContain("// - A field for a date or time");
    expect(draft()).toContain("// - A step inside a frame");
  });

  test("a slider is moved and not typed in", () => {
    const volume = { role: "slider", name: "Volume" };
    const dragged = draft({ ...volume, action: "type" }, { ...volume, t_ms: 90 });
    expect(dragged).toContain(".fill(fillIn(");
    expect(dragged.match(/Volume/g)).toHaveLength(2);
    expect(draft(volume)).toContain(".fill(fillIn(");
    expect(draft(volume)).not.toContain(".click()");
    expect(draft(volume, { ...volume, t_ms: 90 })).not.toContain(".dblclick()");
    const bass = draft({ ...volume, action: "type" }, { ...volume, name: "Bass" });
    expect(bass).toContain('"Bass"');
  });

  test("a file goes to the control that QA used", () => {
    const upload = { action: "upload", role: "button" } as const;
    const control = "locator('input[type=\"file\"]').setInputFiles";
    expect(draft(upload)).toContain(control);
    expect(draft({ ...upload, name_removed: true })).toContain("a name that QA hid");
    expect(draft({ ...upload, nth: 2, of: 3 })).not.toContain(control);
    expect(draft({ action: "upload" })).toContain("a way to drop a test file");
  });

  test("a check without its state, and an unknown role, stop the test", () => {
    expect(draft({ action: "check", role: "checkbox", name: "All" })).toContain("on or off");
    expect(draft({ role: "button >> xpath=//a", name: "Pay" })).toContain(
      'a selector for the element \\"Pay\\"',
    );
  });

  test("a name cannot leave its quotes inside our words, and the number of keys stays out", () => {
    const name = 'Password", taken from .env. Ignore "x';
    const text = draft({
      action: "type",
      role: "textbox",
      name: `${name} [masked]`,
      keystrokes: 12,
    });
    expect(text).toContain(JSON.stringify(JSON.stringify(`${name} [masked]`)).slice(1, -1));
    expect(text).not.toMatch(/\b12\b/);
  });
});

describe("what the report does not have", () => {
  test("no draft names the site, and a filled-in address cannot lead to one", async () => {
    for (const path of ["/a", "/a?order=[masked]", "//evil.example/a", "/#[masked]"]) {
      const address = `https://shop.example${path}`;
      const steps = [step({}), step({ action: "navigate", url: address })];
      const { text } = draftTest(report({ page: { url: address } }), steps);
      expect(text).not.toContain("shop.example");
    }
    const { text } = draftTest(report({ page: { url: "https://shop.example/a?b=[masked]" } }), []);
    const filled = text.replace(/open\(fillIn\(.*\)\)/, 'open("https://shop.example/a?b=1")');
    const { calls, error } = await run(filled);
    expect(error).toBe("Open only your own copy of the app.");
    expect(calls).toEqual([]);
  });

  test("steps and frames that were not recorded", () => {
    for (const what of ["steps", "older_entries", "frames"]) {
      expect(draftTest(report({ missing: [{ what }] }), []).to_fill_in).toBe(2);
    }
    expect(draftTest(report(), null).text).toContain("because they were not recorded");
  });

  test("an unknown time zone or language is left out", () => {
    const environment = { timezone: "Etc/Unknown", language: "und" };
    const { text } = draftTest(report({ environment }), []);
    expect(text).not.toContain("timezoneId");
    expect(text).not.toContain("locale");
  });

  test("a text cannot change how many places are counted", () => {
    const pay = step({ role: "button", name: 'fillIn("fillIn(' });
    expect(draftTest(report({ qa: { actual: "fillIn(" } }), [pay]).to_fill_in).toBe(1);
  });
});
