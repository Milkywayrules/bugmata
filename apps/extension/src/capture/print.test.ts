import { expect, test } from "bun:test";

// Bun has no page, and the printer asks what kind of thing a value is.
const Missing = function Missing() {};
Object.assign(globalThis, { Element: Missing, Node: Missing });
const { print, printCall } = await import("./print.ts");

test("hides everything under a key that names a secret", () => {
  expect(print({ token: { value: "abc" }, user: 7 })).toBe('{token: "[masked]", user: 7}');
  expect(print({ passwords: ["hunter2"], pass: "hunter2", pin: 1234 })).toBe(
    '{passwords: "[masked]", pass: "[masked]", pin: "[masked]"}',
  );
  expect(print({ otpCode: "483920", cvv2: 123, apiAccessKey: "a1", statusCode: 500 })).toBe(
    '{otpCode: "[masked]", cvv2: "[masked]", apiAccessKey: "[masked]", statusCode: 500}',
  );
  expect(print(new Map([["token", "abc"]]))).toBe('Map(1) {"token" => "[masked]"}');
  // Whether there is one is often the bug.
  expect(print({ token: null, session: undefined })).toBe("{token: null, session: undefined}");
});

test("calls no getter", () => {
  let calls = 0;
  const value = {
    get total() {
      calls += 1;
      return 1;
    },
  };
  expect(print(value)).toBe("{total: (…)}");
  expect(calls).toBe(0);
});

test("fills in placeholders and ends circles", () => {
  const circle: Record<string, unknown> = {};
  circle["self"] = circle;
  expect(printCall(["%c%s has %d", "color: red", "Cart", 2, circle]).text).toBe(
    "Cart has 2 {self: [circular]}",
  );
});
