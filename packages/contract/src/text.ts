/** What the extension writes in place of a value that it removed. */
export const MASKED = "[masked]";

export const TEXT_LIMIT = 500;
export const STACK_LIMIT = 4000;

// Control characters (except tab and newline), zero-width and direction marks,
// variation selectors and the "tag" block. They can hide text from a person
// while an AI still reads it, or run commands in a terminal.
const HIDDEN =
  // oxlint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0000}-\u{e0fff}]/gu;

/** Makes captured text safe to show: hidden characters become a visible mark. */
export function visibleText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(HIDDEN, "\ufffd").toWellFormed();
}

/** Cuts text to a number of characters without splitting an emoji in half. */
export function cutText(text: string, limit: number): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  return { text: text.slice(0, limit).replace(/[\ud800-\udbff]$/, ""), truncated: true };
}
