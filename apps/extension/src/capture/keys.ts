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

/** Whether a key changes the text of a field, unless Ctrl or Command makes it a shortcut. */
export const isTextKey = ({ key, ctrlKey, metaKey }: Press): boolean =>
  !ctrlKey && !metaKey && ([...key].length === 1 || key === "Backspace" || key === "Delete");

/** A shortcut such as those for undo and paste. Those for select all and copy change nothing. */
export const mayEdit = ({ key, ctrlKey, metaKey }: Press): boolean =>
  (ctrlKey || metaKey) && /^(?:.|Backspace|Delete)$/u.test(key) && !/^[ac]$/i.test(key);

/** Undo, redo, cut and paste, which are never anything else in an editor. */
export const isEditShortcut = (press: Press): boolean =>
  mayEdit(press) && /^[xvyz]$/i.test(press.key);

/** In a control with a hidden choice, the other keys can move it. */
export const leavesValue = (key: Step["key"]): boolean =>
  key !== undefined && /^(?:Enter|Escape|(?:Shift\+)?Tab|F\d+)$/.test(key);
