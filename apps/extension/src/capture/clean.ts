/**
 * Removes secrets from what a page wrote, before it is stored or sent. It runs
 * inside the page's tab. It cannot know a person's name from a label, so QA also
 * looks at everything before it goes out.
 */
import { MASKED, maskAddress } from "@bugmata/contract/text";
import { FIRST_WORD, isSecretName } from "./secret-names.ts";

export interface Cleaned {
  text: string;
  /** How many parts of addresses were hidden. */
  urls: number;
  /** How many secrets were hidden in other text. */
  secrets: number;
}

// Every rule has an upper limit for repeated parts. A page can log anything, and
// a rule without a limit would freeze the tab on some texts.
const EMAIL =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}(?:@|%40)[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/giu;
const JWT = /\beyJ[\w-]{8,}(?:\.[\w-]*)*/g;
const PRIVATE_KEY =
  /-----BEGIN [A-Z ]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]{0,40}-----|$)/g;
/** Keys of common services, which start in a way that nothing else does. */
const KNOWN_KEY =
  /\b(?:sk|pk|rk|whsec)[-_][\w-]{16,}|\bgh[a-z]_\w{16,}|\bgithub_pat_\w{16,}|\bglpat-[\w-]{16,}|\bxox[a-z]-[\w-]{10,}|\bnpm_\w{20,}|\bSG\.[\w-]{10,}(?:\.[\w-]+)?|\bAIza[\w-]{20,}|\bya29\.[\w-]{10,}|\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g;
/** Everything after these up to the end of the line, because their values have many forms. */
const HEADER =
  /(?<![\w-])((?:proxy-)?authorization|(?:set-)?cookie)(\s{0,4}[:=]\s{0,4})(?!\\?["'])([^\n]{1,5000})/gi;
/** `postgres://me:password@db`. */
const USER_IN_ADDRESS =
  /\b([a-z][a-z\d+.-]{1,20}:\/\/)(?:[^\s/@:]{0,200}:[^\s"<>]{1,500}|[^\s/@"'<>]{1,500})@/gi;
/** `["authorization", "Token x"]`, which is how code lists headers. */
const HEADER_PAIR =
  /(["'])((?:proxy-)?authorization|(?:set-)?cookie|api-key|x[\w-]{0,30}(?:(?:-|api|access|auth|private|secret)key|token|secret))\1(\s{0,4},\s{0,4})(["'])((?:(?!\4)(?:\\.|[^\n])){1,5000})/gi;
/** `"token": {` and `"passwords": [`. */
const NAMED_GROUP = /(?<![\w-])([\w-]{2,64})\\?["']?\s{0,4}[:=]\s{0,4}(?=[{[])/g;
const SCHEME = /\b(bearer|basic|digest)(\s+)[\w.~+/=-]{6,}/gi;
/** `password: x`, `"access_token":"x"`, `sessionId=x`. The name stays, and the value goes. */
const NAMED = new RegExp(
  `(?<![\\w-])((?:${FIRST_WORD})?[\\w-]{2,64})` +
    /(\\?["']?\s{0,4}[:=]\s{0,4})(\\?["'])?([^\s"',;&}\])\\]{1,5000})/.source,
  "gi",
);
/** The same with a value in quotes, which may hold spaces. */
const QUOTED =
  /(?<![\w-])([\w-]{2,64})(\\?["']?\s{0,4}[:=]\s{0,4})(\\?["'])((?:(?!\3)(?:\\.|[^\n])){1,5000})/gi;
/** A card number with nothing attached, so it cannot be the start of a longer secret. */
const CARD_ALONE = /(?<![^\s"'=:,;([{])\d(?:[ -]?\d){12,18}(?![^\s"',;)\]}&\\])/g;
const CARD = /(?<![\d.])\d(?:[ -]?\d){12,18}(?!\.?\d)/g;
const ADDRESS =
  // A quote or a bracket in the middle belongs to the address, and one at its end does not.
  /\b(?:https?|wss?|ftp|blob:https?):\/\/(?:[^\s"'<>`)\]}]|[')\]}](?=[')\]}]{0,3}(?:[\w&=%+?#/[(]|[.-]\w)))+/gi;
/** `)token:` behind an address, which starts a new value and is not part of the address. */
const NAME_BEHIND = /[')\]}]{1,3}&?([\w-]{2,64})(?=([:=])|$)/g;
/** An address, and what follows it without a space, up to the next address. */
const ADDRESS_AND_REST = new RegExp(
  `(${ADDRESS.source})((?:(?!(?:https?|wss?|ftp|blob):)[^\\s"<>\`]){0,5000})`,
  "gi",
);
/** A value there. The brackets and quotes at its end stay. */
const VALUE_BEHIND = /([?&#][^=&#]{0,64}=)[^&#]*[^&#)\]}'",;:.]/g;
/**
 * `?name=x` and `&name=x` wherever they are left. No rule finds every address that a
 * page writes in its own way, and these are values also without one. It also takes
 * what is left behind a secret that was hidden first.
 */
const VALUE_ANYWHERE =
  /([?&#][^\s=&#?"'<>`]{1,64}=)(?!\[masked\][)\]}',;:.]*(?:[\s&#"<>`]|$))[^\s&#"<>`]*[^\s&#"<>`)\]}',;:.]/g;
/** `/orders?q=x`, without a site in front. */
const SHORT_ADDRESS =
  // A quote belongs to the path in `/it's` and in `/items(name='x')`, and not in `'/a','b'`.
  // oxlint-disable-next-line no-control-regex -- our own mark, see cleanText
  /(?<=^|[\s"'`(=])(\/(?:[^\s"'`<>?\u0000]|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}])|(?<=[(=])'|(?<![(=])'(?=\)|,\w{1,40}=')){0,2000}\?[^\s"'`<>)]+)([^\s"<>`]{0,5000})/gu;
const LONG_WORD = /[\w+/=-]{20,}/g;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function isCard(text: string): boolean {
  const digits = [...text.replace(/\D/g, "")].map(Number).toReversed();
  const sum = digits.reduce((total, digit, at) => {
    const value = at % 2 ? digit * 2 : digit;
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return digits.length >= 13 && sum % 10 === 0 && new Set(digits).size > 1;
}

/** Looks made by a machine: long, and letters mixed with digits. */
export function looksRandom(word: string): boolean {
  if (word.length < 20 || UUID.test(word)) return false;
  const digits = word.replace(/\D/g, "").length;
  if (/^(?:[\da-f]+|[\dA-F]+)$/.test(word))
    return word.length >= 32 && digits > 0 && digits < word.length;
  if (!/[a-z]/i.test(word) || word.split("/").length > 3) return false;
  // Words joined by dashes, such as a class name or a readable address.
  if (/^[a-z]+(?:[-_][a-z]+)*[-_]?\d{0,3}$/i.test(word)) return false;
  return digits >= (word.length >= 40 ? 1 : 3) && /[a-z]/.test(word) && /[A-Z_/+=-]|\d/.test(word);
}

const TELLS_A_SECRET =
  /^(?:reset|reset-password|password|token|tokens|invite|invites|invitation|join|verify|confirm|activate|magic|magic-link|unsubscribe|share|shared|secret|auth|session|otp)$/i;
/** Ordinary words that follow those, such as in `/password/new`. */
const PLAIN_WORD = /^[a-z]{1,12}(?:[-_.][a-z]{1,12})*$/i;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A field can hold a whole book. Its start is enough to find it, and the rest costs time. */
const LONGEST_VALUE = 5000;
/** Hides each of these texts, also in the form that it has in an address. */
export function hideAll(text: string, values: string[]): { text: string; count: number } {
  let count = 0;
  let result = text;
  // A page can put anything into a field, also half of a character, or a whole book.
  const whole = values
    .filter(({ length }) => length <= text.length)
    .map((value) => value.slice(0, LONGEST_VALUE).toWellFormed());
  for (const value of whole.toSorted((a, b) => b.length - a.length)) {
    const forms = new Set([value, encodeURIComponent(value), value.replaceAll(" ", "+")]);
    for (const form of forms) {
      const plain = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // One letter is not a secret inside other words, and hiding it there makes them unreadable.
      // Chinese and Japanese have no spaces, and two signs can be a whole name.
      const pattern = new RegExp(
        value.length < 3
          ? `(?<![\\p{Script=Latin}\\p{N}])${plain}(?![\\p{Script=Latin}\\p{N}])`
          : plain,
        "giu",
      );
      result = result.replace(pattern, () => {
        count += 1;
        return MASKED;
      });
    }
  }
  return { text: result, count };
}

/** Hides the values of fields in the name of what holds them. */
export function hideFields(name: string, values: string[]): { text: string; count: number } {
  const text = name.slice(0, 4000);
  // A name that is cut can end in the middle of a value.
  let end = text.length;
  for (const value of new Set(values)) {
    if (value.length <= 6) continue;
    const start = value.slice(0, 6);
    let at = text.indexOf(start, Math.max(0, text.length - value.length));
    for (let tries = 0; at !== -1 && at < end && tries < 100; tries++) {
      if (value.startsWith(text.slice(at))) end = at;
      at = text.indexOf(start, at + 1);
    }
  }
  const isCut = end < text.length;
  // A value that is longer than the name cannot be in it as a whole.
  const others = [...new Set(values)].filter(({ length }) => length <= end);
  const hidden = hideAll(text.slice(0, end), others);
  return {
    text: hidden.text + (isCut ? MASKED : ""),
    count: hidden.count + (isCut ? 1 : 0),
  };
}

/** Short words are left out. Otherwise "test" in a field would hide half of the page. */
function isWorth({ value, secret }: { value: string; secret: boolean }): boolean {
  const least = secret ? 3 : /[\d@]/.test(value) ? 4 : 6;
  return value.length >= least && value.length <= LONGEST_VALUE;
}

/** What is gone from a text, as a number of letters, and what is new in it. */
function changeOf(before: string, after: string): { gone: number; added: string } {
  const most = Math.min(before.length, after.length);
  let same = 0;
  while (same < most && before[same] === after[same]) same++;
  let end = 0;
  while (end < most - same && before.at(-1 - end) === after.at(-1 - end)) end++;
  return { gone: before.length - same - end, added: after.slice(same, after.length - end) };
}

/**
 * Who changed a field: the person, as the browser says, or perhaps the page. An editor that
 * handles keys itself looks like the page, so the last key tells the two apart.
 */
export type ChangedBy = { person: true } | { person: false; key?: string | undefined };

/** A page can have endless fields. */
const MOST_VALUES = 200;
/** What a person typed on this page. It never leaves the page; it is only used to hide the same text. */
export class TypedValues {
  #values = new Map<object, { value: string; secret: boolean; byPerson: boolean }>();
  /** What a field held before it was emptied or changed at once. The page can still send or log that. */
  #earlier = new Set<string>();

  set(field: object, text: string, secret: boolean, by: ChangedBy): void {
    const value = text.trim();
    const before = this.#values.get(field);
    const isSame = before?.value === value;
    if (before && !isSame) {
      const { gone, added } = changeOf(before.value, value);
      const isTyping =
        gone <= 1 &&
        (by.person ||
          // The browser told us what the person typed, so this is the page's own change.
          (!before.byPerson && (added.trim() === by.key || /^[\p{L}\p{M}\p{N}\s]?$/u.test(added))));
      if (!isTyping) this.keep(before.value, before.secret);
      // A comma can end a tag, and the page sends the tag without it.
      if (!isTyping && !by.person)
        this.keep(before.value.replace(/[^\p{L}\p{M}\p{N}]+$/u, ""), before.secret);
    }
    // The last value of each field is enough, and a page can have endless fields.
    this.#values.delete(field);
    this.#values.set(field, {
      value,
      // Its label can be gone already when the page sends it.
      secret: secret || before?.secret === true,
      byPerson: by.person || (isSame && before.byPerson),
    });
    if (this.#values.size > MOST_VALUES) this.#values.delete(this.#values.keys().next().value!);
  }

  /** Hides a text that is in no field, or not anymore. */
  keep(value: string, secret: boolean): void {
    const text = value.trim();
    if (!isWorth({ value: text, secret })) return;
    this.#earlier.delete(text);
    this.#earlier.add(text);
    if (this.#earlier.size > MOST_VALUES)
      this.#earlier.delete(this.#earlier.values().next().value!);
  }

  hideIn(text: string): { text: string; count: number } {
    const values = [...this.#values.values()].filter(isWorth).map(({ value }) => value);
    return hideAll(text, [...new Set([...values, ...this.#earlier])]);
  }
}

/** An address without its values, and without path parts that look like secrets. */
export function cleanAddress(address: string, typed?: TypedValues): { text: string; urls: number } {
  const masked = maskAddress(address);
  let urls = masked.split(MASKED).length - address.split(MASKED).length;
  const end = masked.search(/[?#]/);
  const place = end === -1 ? masked : masked.slice(0, end);
  const start = /^[a-z][a-z0-9+.-]*:\/*[^/]*/i.exec(place)?.[0].length ?? 0;
  const parts = place.slice(start).split("/");
  const cleaned = parts.map((part, at) => {
    // A file name of a script, perhaps with a line number behind it.
    if (!part || part === MASKED || /\.(?:m?js|css|map)(?::\d+)*$/i.test(part)) return part;
    const [, word = "", line = ""] = /^(.*?)((?::\d+)*)$/.exec(part)!;
    const plain = decoded(word);
    const secret =
      cleanWords(plain).secrets > 0 ||
      (typed?.hideIn(plain).count ?? 0) > 0 ||
      (TELLS_A_SECRET.test(parts[at - 1] ?? "") && plain.length >= 4 && !PLAIN_WORD.test(plain));
    if (!secret) return part;
    urls += 1;
    return MASKED + line;
  });
  return {
    text: place.slice(0, start) + cleaned.join("/") + (end === -1 ? "" : masked.slice(end)),
    urls: Math.max(0, urls),
  };
}

/** Where the bracket that opens at `start` closes. Without its partner, that is the end of the text. */
function endOfGroup(text: string, start: number): number {
  let depth = 0;
  let quote = "";
  /** Quotes inside a string have a backslash in front when the group is itself in a string. */
  let isEscaped = false;
  let slashes = 0;
  let before = "";
  for (let at = start; at < text.length; at++) {
    const sign = text[at]!;
    if (sign === "\\") {
      slashes += 1;
      continue;
    }
    if (quote) {
      if (sign === quote && (isEscaped ? slashes % 4 === 1 : slashes % 2 === 0)) quote = "";
    } else if (sign === '"' || (/['`]/.test(sign) && /[:[{,(]/.test(before))) {
      quote = sign;
      isEscaped = slashes > 0;
    } else if (sign === "{" || sign === "[") depth += 1;
    else if (sign === "}" || sign === "]") {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
    slashes = 0;
    if (sign.trim()) before = sign;
  }
  return text.length;
}

/** A list or an object under a secret name is hidden as a whole, up to its last bracket. */
function withoutGroups(text: string, hide: () => string): string {
  let result = "";
  let done = 0;
  for (const found of text.matchAll(NAMED_GROUP)) {
    const start = found.index + found[0].length;
    if (start < done || !isSecretName(found[1]!)) continue;
    const end = endOfGroup(text, start);
    const isOurs = text.slice(start, end) === MASKED;
    result += text.slice(done, start) + (isOurs ? MASKED : hide());
    done = end;
  }
  return result + text.slice(done);
}

function cleanWords(text: string): { text: string; secrets: number } {
  let secrets = 0;
  const hide = () => {
    secrets += 1;
    return MASKED;
  };
  const named = (whole: string, name: string, middle: string, quote = "", value: string) =>
    isSecretName(name) && value !== MASKED && value !== MASKED.slice(0, -1)
      ? name + middle + quote + hide()
      : whole;
  const hideCard = (digits: string) => (isCard(digits) ? hide() : digits);
  const result = withoutGroups(text, hide)
    .replace(PRIVATE_KEY, hide)
    .replace(
      HEADER_PAIR,
      (_, outer: string, name: string, middle: string, quote: string) =>
        outer + name + outer + middle + quote + hide(),
    )
    .replace(JWT, hide)
    .replace(KNOWN_KEY, hide)
    .replace(HEADER, (whole, name: string, middle: string, value: string) =>
      value === MASKED ? whole : name + middle + hide(),
    )
    .replace(USER_IN_ADDRESS, (_, scheme: string) => `${scheme}${hide()}@`)
    .replace(SCHEME, (_, scheme: string, space: string) => scheme + space + hide())
    // Before the names, because they would take only the first part of "Card number: 4111 1111 ...".
    // One with spaces can touch any sign, because no other secret has spaces like that.
    .replace(CARD, (digits) => (digits.includes(" ") ? hideCard(digits) : digits))
    .replace(CARD_ALONE, hideCard)
    .replace(QUOTED, named)
    .replace(NAMED, named)
    .replace(EMAIL, hide)
    .replace(CARD, hideCard)
    .replace(LONG_WORD, (word) => (looksRandom(word) ? hide() : word));
  return { text: result, secrets };
}

function endOfAddress(found: string): number {
  const query = found.indexOf("?");
  for (const { index, 1: name, 2: sign } of found.matchAll(NAME_BEHIND)) {
    // In a query, `)&token=` is the next value of the address.
    const isInQuery = query !== -1 && index > query && sign === "=";
    if (!isInQuery && isSecretName(name!)) return index;
  }
  return found.length;
}

/** Text from the page, such as the name of a button or a console message. */
export function cleanText(text: string, typed?: TypedValues): Cleaned {
  let urls = 0;
  // Addresses are taken out first, so that the other rules do not see half of one.
  const addresses: string[] = [];
  const keep = (address: string) => {
    const cleaned = cleanAddress(address, typed);
    urls += cleaned.urls;
    return `\u0000${addresses.push(cleaned.text) - 1}\u0000`;
  };
  const hideValue = (_: string, before = "") => {
    urls += 1;
    return before + MASKED;
  };
  /** Not every sign tells whether the address goes on, such as in `?id=in.(1),name=x`. */
  const cleanRest = (found: string, end: number, rest: string) => {
    if (end < found.length) return (found.slice(end) + rest).replace(VALUE_BEHIND, hideValue);
    // A password can end here: `https://me:p'$x@site`.
    const isInPlace = /^[a-z:]+\/\/[^/?#]*$/i.test(found);
    const start = isInPlace
      ? rest.replace(/^[^/?#]*@/, () => hideValue("") + "@")
      : /[?#]/.test(found)
        ? rest.replace(/^[^&#]*[^&#)\]}'",;:.]/, () => hideValue(""))
        : rest;
    return start.replace(VALUE_BEHIND, hideValue);
  };
  const keepBoth = (_: string, found: string, rest: string) => {
    const end = endOfAddress(found);
    return keep(found.slice(0, end)) + cleanRest(found, end, rest);
  };
  const without = text
    .replaceAll("\u0000", "\ufffd")
    .replace(ADDRESS_AND_REST, keepBoth)
    .replace(SHORT_ADDRESS, keepBoth);
  // An address can hold the mark of an earlier one.
  const restore = (part: string): string =>
    // oxlint-disable-next-line no-control-regex -- our own mark, which no text from outside can hold
    part.replace(/\u0000(\d+)\u0000/g, (_, at: string) => restore(addresses[Number(at)] ?? ""));
  const words = cleanWords(without);
  // After the secrets, so that it does not cut one of them in half.
  words.text = words.text.replace(VALUE_ANYWHERE, hideValue);
  const hidden = typed?.hideIn(words.text) ?? { text: words.text, count: 0 };
  return {
    text: restore(hidden.text).replaceAll("\u0000", ""),
    urls,
    secrets: words.secrets + hidden.count,
  };
}
