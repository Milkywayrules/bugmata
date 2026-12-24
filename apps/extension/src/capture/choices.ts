import { browser } from "wxt/browser";
import type { Entry } from "./messages.ts";

/**
 * The options that someone chose in a dropdown. They can be private, such as a
 * diagnosis, so a step only says that something was chosen, and the option waits here
 * until QA reveals it. The browser keeps this in memory, never on the disk, and
 * code inside a web page cannot read it.
 */

const under = (id: string) => `chosen/${id}/`;
const keyOf = (id: string, entry: Entry) => under(id) + entry.key;

/** Keeps the options of these steps. A step can change, and then only the last one counts. */
export async function keepChoices(id: string, entries: Entry[]): Promise<void> {
  const choices = entries.filter(({ kind, data }) => kind === "step" && data.action === "select");
  if (choices.length === 0) return;
  const kept = new Map<string, string>();
  const gone = new Set<string>();
  for (const entry of choices) {
    const { chosen } = entry as Extract<Entry, { kind: "step" }>;
    const key = keyOf(id, entry);
    kept.delete(key);
    gone.delete(key);
    if (chosen) kept.set(key, chosen);
    else gone.add(key);
  }
  // An older option of the same step must not stay when the new one cannot be kept.
  await browser.storage.session.remove([...gone, ...kept.keys()]);
  if (kept.size) await browser.storage.session.set(Object.fromEntries(kept));
}

/** By the key of the step. Empty after the browser was closed. */
export async function readChoices(id: string): Promise<Map<string, string>> {
  const all = await browser.storage.session.get<Record<string, string>>(null);
  return new Map(
    Object.entries(all).flatMap(([key, chosen]) =>
      key.startsWith(under(id)) ? [[key.slice(under(id).length), chosen]] : [],
    ),
  );
}

/** Those of one recording, or all of them. */
export async function forgetChoices(id?: string): Promise<void> {
  const all = Object.keys(await browser.storage.session.get(null));
  await browser.storage.session.remove(
    all.filter((key) => key.startsWith(id ? under(id) : "chosen/")),
  );
}
