/**
 * Writes what a page logged as text, the way a console does. It calls no getter of
 * an object, because that could change the page. An error with a message that is a
 * getter, and a `Proxy`, still notice that they are read.
 */

const MAX_DEPTH = 3;
const MAX_ITEMS = 20;
const SECRET_KEY =
  /passw|secret|token|api[-_]?key|authorization|cookie|credential|session|(?:^|[-_])(?:pass|pwd|auth|otp|pin|cvv|cvc|sid)$/i;
/** What is under such a key is hidden as a whole, because a list or an object can hold it too. */
const isSecret = (key: unknown, value: unknown) =>
  typeof key === "string" &&
  SECRET_KEY.test(key) &&
  value !== undefined &&
  value !== null &&
  typeof value !== "boolean" &&
  typeof value !== "function";
const HIDDEN = '"[masked]"';

const quoted = (text: string) =>
  JSON.stringify(text.length > 200 ? `${text.slice(0, 200)}…` : text);

/** Reads a plain value. A getter could change the page, so it is only named. */
function read(object: object, key: PropertyKey): { value: unknown } | undefined {
  const property = Reflect.getOwnPropertyDescriptor(object, key);
  return property && "value" in property ? { value: property.value } : undefined;
}

function nameOf(object: object): string {
  const prototype = Reflect.getPrototypeOf(object);
  const made = prototype && read(prototype, "constructor")?.value;
  const name = typeof made === "function" ? read(made, "name")?.value : undefined;
  return typeof name === "string" ? name : "Object";
}

function printElement(element: Element): string {
  const id = element.id ? `#${element.id}` : "";
  return `<${element.localName}${id}>`;
}

/** The name and message of an error, and its stack when it has one. */
export function printError(error: unknown): { text: string; stack?: string } {
  if (!(error instanceof Error) && !(error instanceof DOMException)) return { text: print(error) };
  const text = `${error.name}: ${error.message}`;
  return typeof error.stack === "string" && error.stack ? { text, stack: error.stack } : { text };
}

export function print(value: unknown, depth = 0, above: object[] = []): string {
  if (typeof value === "string") return depth ? quoted(value) : value;
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "function") return `ƒ ${read(value, "name")?.value ?? ""}`.trim();
  if (typeof value !== "object" || value === null) return String(value);
  if (above.includes(value)) return "[circular]";
  if (value instanceof Error || value instanceof DOMException) return printError(value).text;
  if (value instanceof Element) return printElement(value);
  if (value instanceof Node) return value.nodeName;
  if (value instanceof Date) return Number.isNaN(+value) ? "Invalid Date" : value.toISOString();
  if (value instanceof RegExp) return String(value);
  const name = nameOf(value);
  if (ArrayBuffer.isView(value)) return `${name}(${value.byteLength} bytes)`;

  const next = [...above, value];
  const list = Array.isArray(value);
  if (depth >= MAX_DEPTH) return list ? `Array(${value.length})` : "{…}";
  if (value instanceof Map || value instanceof Set) {
    const isMap = value instanceof Map;
    const all = isMap ? Map.prototype.entries.call(value) : Set.prototype.values.call(value);
    const items = [...all].slice(0, MAX_ITEMS).map((item) => {
      if (!isMap) return print(item, depth + 1, next);
      const [key, held] = item as [unknown, unknown];
      const text = isSecret(key, held) ? HIDDEN : print(held, depth + 1, next);
      return `${print(key, depth + 1, next)} => ${text}`;
    });
    return `${name}(${value.size}) {${items.join(", ")}${value.size > MAX_ITEMS ? ", …" : ""}}`;
  }
  const keys = list
    ? [...Array(Math.min(value.length, MAX_ITEMS + 1)).keys()].map(String)
    : Object.keys(value);
  const parts = keys.slice(0, MAX_ITEMS).map((key) => {
    const found = read(value, key);
    const text =
      found && isSecret(key, found.value)
        ? HIDDEN
        : found
          ? print(found.value, depth + 1, next)
          : "(…)";
    return list ? text : `${key}: ${text}`;
  });
  if (keys.length > MAX_ITEMS) parts.push("…");
  if (list) return `[${parts.join(", ")}]`;
  return `${name === "Object" ? "" : `${name} `}{${parts.join(", ")}}`;
}

/** One console call, with the usual placeholders such as `%s` filled in. */
export function printCall(values: readonly unknown[]): { text: string; stack?: string } {
  let rest = [...values];
  let start: string[] = [];
  if (typeof rest[0] === "string" && rest.length > 1) {
    const [pattern, ...others] = rest as [string, ...unknown[]];
    const filled = pattern.replace(/%([sdifoOc%])/g, (whole, kind: string) => {
      if (kind === "%") return "%";
      if (others.length === 0) return whole;
      const value = others.shift();
      // `%c` holds colors for the console.
      if (kind === "c") return "";
      return print(value);
    });
    start = [filled];
    rest = others;
  }
  const text = [...start, ...rest.map((value) => print(value))].join(" ");
  const error = values.find((value) => value instanceof Error);
  const stack = error && printError(error).stack;
  return stack ? { text, stack } : { text };
}
