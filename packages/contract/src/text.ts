/** What the extension writes in place of a value that it removed. */
export const MASKED = "[masked]";

export const TEXT_LIMIT = 500;
export const STACK_LIMIT = 4000;

// Control characters (except tab and newline), zero-width and direction marks,
// variation selectors and the "tag" block. They can hide text from a person
// while an AI still reads it, or run commands in a terminal.
const HIDDEN =
  // oxlint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e0fff}]/gu;

/** Makes captured text safe to show: hidden characters become a visible mark. */
export function visibleText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(HIDDEN, "\ufffd").toWellFormed();
}

/** The same data as JSON, with hidden characters written as `\u202e` instead of left raw. */
export function visibleJson(data: unknown): string {
  return JSON.stringify(data, null, 2).replace(HIDDEN, (character) =>
    Array.from(
      { length: character.length },
      (_, unit) => `\\u${character.charCodeAt(unit).toString(16).padStart(4, "0")}`,
    ).join(""),
  );
}

/** Cuts text to a number of characters and ends it with "…". Never splits an emoji. */
export function cutText(text: string, limit: number): { text: string; truncated: boolean } {
  if (text.length <= limit) return { text, truncated: false };
  const kept = text.slice(0, limit - 1).replace(/[\ud800-\udbff]$/, "");
  return { text: `${kept}…`, truncated: true };
}

/**
 * Hides the parts of an address that often carry secrets: a name and password,
 * every query value and everything after `#`. Secrets inside the path are left
 * to the filter in the extension. Masking twice changes nothing.
 */
export function maskAddress(text: string): string {
  const address = text.trim();
  // These hold a whole document or script instead of the place of one.
  const inline = /^(data|javascript):/i.exec(address.replace(/^[\s\ufffd]+/, ""));
  if (inline) return `${inline[1]!.toLowerCase()}:${MASKED}`;

  const [withoutHash = "", ...hash] = address.split("#");
  const [place = "", ...query] = withoutHash.split("?");
  const pairs = query
    .join("?")
    .split("&")
    .map((pair) => {
      const equals = pair.indexOf("=");
      if (equals === -1) return pair && MASKED;
      return pair.slice(0, equals + 1) + (equals + 1 < pair.length ? MASKED : "");
    });
  return (
    // Browsers also accept `https:/name:password@` and backslashes.
    place.replace(/^((?:[a-z][a-z0-9+.-]*:)+[\\/]*|[\\/]{2,})[^\\/]+@/i, `$1${MASKED}@`) +
    (query.length > 0 ? `?${pairs.join("&")}` : "") +
    (hash.join("#") ? `#${MASKED}` : "")
  );
}
