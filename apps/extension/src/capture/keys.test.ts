import { STEP_KEYS } from "@usetarsee/contract";
import { expect, test } from "bun:test";
import { isEditShortcut, isTextKey, leavesValue, mayEdit, nameOfKey } from "./keys.ts";

const event = (key: string, held: Partial<KeyboardEvent> = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...held,
});
const press = (key: string, held?: Partial<KeyboardEvent>) => nameOfKey(event(key, held));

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

test("knows the keys that change a text", () => {
  const keys = ["a", "あ", "😀", " ", "Backspace", "Delete", "Enter", "ArrowUp", "Shift", "F1"];
  expect(keys.filter((key) => isTextKey(event(key)))).toEqual(keys.slice(0, 6));
  for (const held of [{ ctrlKey: true }, { metaKey: true }]) {
    expect(keys.filter((key) => isTextKey(event(key, held)))).toEqual([]);
    const shortcuts = ["a", "c", "s", "v", "x", "Z", "Backspace", "Tab"];
    const chosen = (is: typeof mayEdit) => shortcuts.filter((key) => is(event(key, held)));
    expect(chosen(mayEdit)).toEqual(["s", "v", "x", "Z", "Backspace"]);
    expect(chosen(isEditShortcut)).toEqual(["v", "x", "Z"]);
    // Some editors strike text through with Ctrl+Shift+X.
    const withShift = shortcuts.filter((key) =>
      isEditShortcut(event(key, { ...held, shiftKey: true })),
    );
    expect(withShift).toEqual(["Z"]);
  }
  // Alt types a sign on a Mac and is a shortcut elsewhere, so only the text can tell.
  expect(isTextKey(event("ß", { altKey: true }))).toBe(false);
  expect(mayEdit(event("ß", { altKey: true }))).toBe(true);
});
