type Entry = { level: "info" | "warn" | "error"; what: string } & Record<string, unknown>;

const errors = new Map<string, number>();

/** One line for each event. Never put an address, a secret or captured text in it. */
export function log(entry: Entry): void {
  const write = { info: console.log, warn: console.warn, error: console.error }[entry.level];
  write(JSON.stringify(entry));
  if (entry.level === "error") errors.set(entry.what, (errors.get(entry.what) ?? 0) + 1);
}

/**
 * What went wrong since the last call, such as `crash 2`. Undefined when nothing did.
 * Put them back when nobody could be told.
 */
export function takeErrors(): { list: string; putBack: () => void } | undefined {
  const list = [...errors].map(([what, count]) => `${what} ${count}`).join(", ");
  const taken = new Map(errors);
  errors.clear();
  if (!list) return undefined;
  const putBack = () => {
    for (const [what, count] of taken) errors.set(what, (errors.get(what) ?? 0) + count);
  };
  return { list, putBack };
}
