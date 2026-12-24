import { STEP_KEYS } from "@usetarsee/contract";
import { expect, test } from "bun:test";
import { leavesValue, nameOfKey } from "./keys.ts";

const press = (key: string, held: Partial<KeyboardEvent> = {}) =>
  nameOfKey({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...held });

test("names exactly the keys that a report may name", () => {
  for (const key of STEP_KEYS) {
    expect(key === "Shift+Tab" ? press("Tab", { shiftKey: true }) : press(key)).toBe(key);
  }
  for (const key of [
    "a",
    "7",
    " ",
    "?",
    "é",
    "あ",
    "Process",
    "Dead",
    "F13",
    "Enterx",
    "Shift+Tab",
  ]) {
    expect(press(key)).toBeUndefined();
  }
});

test("does not call it plain Enter when another key is held", () => {
  for (const held of ["ctrlKey", "altKey", "metaKey", "shiftKey"]) {
    expect(press("Enter", { [held]: true })).toBeUndefined();
  }
});

test("knows the keys that neither type nor choose", () => {
  expect(STEP_KEYS.filter(leavesValue).slice(0, 5)).toEqual([
    "Enter",
    "Tab",
    "Shift+Tab",
    "Escape",
    "F1",
  ]);
});
