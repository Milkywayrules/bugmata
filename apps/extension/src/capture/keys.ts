/** Decides what a report may say about a pressed key. */
import type { Step } from "@usetarsee/contract";

// The list in the contract would bring its whole library into every page. A test compares the two.
const TYPES_NOTHING =
  /^(?:Enter|Tab|Escape|Backspace|Delete|Arrow(?:Up|Down|Left|Right)|Home|End|PageUp|PageDown|F(?:[1-9]|1[0-2]))$/;

type Press = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">;

/** The name of a key that types nothing. Enter with another key held down is not plain Enter. */
export function nameOfKey(event: Press): Step["key"] {
  if (event.ctrlKey || event.altKey || event.metaKey) return undefined;
  if (event.key === "Tab" && event.shiftKey) return "Shift+Tab";
  if (event.shiftKey || !TYPES_NOTHING.test(event.key)) return undefined;
  return event.key as Step["key"];
}

/** Whether a key changes the text of a field, unless another key makes it a shortcut. */
export const isTextKey = ({ key, ctrlKey, altKey, metaKey }: Press): boolean =>
  !ctrlKey &&
  !altKey &&
  !metaKey &&
  ([...key].length === 1 || key === "Backspace" || key === "Delete");

/** Undo, paste, or a sign typed with Alt. Select all and copy change nothing. */
export const mayEdit = ({ key, ctrlKey, altKey, metaKey }: Press): boolean =>
  (ctrlKey || altKey || metaKey) && /^(?:.|Backspace|Delete)$/u.test(key) && !/^[ac]$/i.test(key);

/** Undo, redo, cut and paste. With Shift, some editors use the others for a format. */
export const isEditShortcut = (press: Press): boolean =>
  (press.ctrlKey || press.metaKey) &&
  !press.altKey &&
  (press.shiftKey ? /^z$/i : /^[xvyz]$/i).test(press.key);

/** In a control with a hidden choice, the other keys can move it. */
export const leavesValue = (key: Step["key"]): boolean =>
  key !== undefined && /^(?:Enter|Escape|(?:Shift\+)?Tab|F\d+)$/.test(key);
