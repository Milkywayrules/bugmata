/**
 * Finds calendars. They have no role of their own, so this counts the cells: a month
 * has days, a year has months, and a decade has years. A picked cell is a choice.
 */

const words = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
/** Without the text of the elements inside it. */
const ownText = (element: Element) =>
  words(
    [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.nodeValue)
      .join(" "),
  );

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function namesOf(kind: "month" | "weekday", language: string): string[] {
  const long = (["long", "short"] as const).flatMap((width) => {
    const format = new Intl.DateTimeFormat(language, {
      ...(kind === "month" ? { day: "numeric", month: width } : { weekday: width }),
      timeZone: "UTC",
    });
    return Array.from({ length: kind === "month" ? 12 : 7 }, (_, at) => {
      const date = kind === "month" ? Date.UTC(2026, at, 1) : Date.UTC(2026, 0, at + 1);
      return format.formatToParts(date).find((part) => part.type === kind)?.value ?? "";
    });
  });
  // In some languages a month alone has another form than in a date.
  const alone = Array.from({ length: kind === "month" ? 12 : 0 }, (_, at) =>
    new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" }).format(
      Date.UTC(2026, at, 1),
    ),
  );
  return [...long, ...alone].map((name) => name.toLowerCase().replace(/\.$/, "")).filter(Boolean);
}

/** Longer names first, so that none is cut short. */
const oneOf = (list: Iterable<string>) =>
  [...new Set(list)]
    .toSorted((a, b) => b.length - a.length)
    .map(escaped)
    .join("|");

interface Names {
  months: Set<string>;
  date: RegExp;
}
const known = new Map<string, Names>();
/** In the language of the page, in that of the browser and in English. */
function names(): Names {
  const languages = [document.documentElement.lang, navigator.language, "en"];
  const id = languages.join(" ");
  const before = known.get(id);
  if (before) return before;
  const all = (kind: "month" | "weekday") =>
    languages.flatMap((language) => {
      try {
        return namesOf(kind, language || "en");
      } catch {
        // The page can write anything there.
        return [];
      }
    });
  const months = new Set(all("month"));
  // Japanese, Chinese and Korean number their months, and the last pattern has those.
  const month = oneOf([...months].filter((name) => !/\d/.test(name)));
  const day = String.raw`(?:weekday,? )?`.replace("weekday", `(?:${oneOf(all("weekday"))})\\.?`);
  const date = new RegExp(
    [
      String.raw`(?<!\p{L})${day}(?:\d{1,2}(?:st|nd|rd|th|\.|º)? (?:de |of )?)?(?:${month})\.?(?: \d{1,2}(?:st|nd|rd|th)?)?(?:,| de)? \d{4}(?!\d)`,
      String.raw`(?<!\p{L})${day}\d{4} (?:${month})\.?(?: \d{1,2})?(?!\p{L}|\d)`,
      String.raw`(?<![\d.])\d{1,2}([./-]) ?\d{1,2}\1 ?\d{4}(?![\d.])`,
      String.raw`(?<![\d.])\d{4}([./-])\d{1,2}\2\d{1,2}(?![\d.])`,
      String.raw`\d{4} ?[年년] ?\d{1,2} ?[月월](?: ?\d{1,2} ?[日일])?`,
      String.raw`(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\b\.?)?(?![\d:])`,
    ].join("|"),
    "giu",
  );
  const result = { months, date };
  known.set(id, result);
  return result;
}

/** A time, a whole date, or a month with its year. The button of a date field often repeats what was picked. */
export function hideDates(text: string, mask: string): { text: string; count: number } {
  let count = 0;
  const hidden = text.replace(names().date, () => {
    count += 1;
    return mask;
  });
  return { text: hidden, count };
}

interface Kind {
  is: (text: string) => boolean;
  /** So many different ones make a calendar. */
  least: number;
}
const KINDS: Kind[] = [
  { is: (text) => /^(?:0?[1-9]|[12]\d|3[01])[日일]?$/.test(text), least: 28 },
  { is: (text) => names().months.has(text.toLowerCase().replace(/\.$/, "")), least: 12 },
  { is: (text) => /^(?:1[89]|2[01])\d\d年?$/.test(text), least: 9 },
  { is: (text) => /^\d{4} ?[-–—] ?\d{4}$/.test(text), least: 9 },
];

/** A page can be very large, and nobody may notice that we look. */
const MOST_ELEMENTS = 1500;
const MOST_IN_A_CELL = 25;
const SKIP = "option,select,input,textarea,[contenteditable]";
const signature = (element: Element) => `${element.tagName} ${element.parentElement?.tagName}`;

/** The one element in here whose own text is a day, a month or a year. */
function partOf(cell: Element): { part: Element; kind: Kind } | undefined {
  const inside = cell.getElementsByTagName("*");
  if (inside.length > MOST_IN_A_CELL) return undefined;
  const parts = [cell, ...inside].filter((each) => !each.matches(SKIP));
  for (const kind of KINDS) {
    const found = parts.filter((each) => kind.is(ownText(each)));
    if (found.length > 0 && new Set(found.map(ownText)).size === 1)
      return { part: found[0]!, kind };
  }
  return undefined;
}

/** The smallest element around this that holds enough cells of the same make. */
function gridAround(part: Element, kind: Kind): Element | undefined {
  const make = signature(part);
  for (let each = part.parentElement; each; each = each.parentElement) {
    const inside = each.getElementsByTagName(part.tagName);
    if (inside.length > MOST_ELEMENTS) return undefined;
    if (inside.length < kind.least) continue;
    const texts = [...inside].filter((one) => signature(one) === make).map(ownText);
    if (new Set(texts.filter(kind.is)).size < kind.least) continue;
    // Page numbers and seats go on after 31.
    return texts.some((text) => /^\d{1,3}$/.test(text) && !kind.is(text)) ? undefined : each;
  }
  return undefined;
}

/** The calendar in which this is a day, a month or a year. */
export function calendarOf(used: Element, isControl: boolean): Element | undefined {
  // A cell can hold more, such as a price. A button inside a cell is not the cell.
  let cell: Element | null = used;
  for (let up = 0; cell && up < 4; up++) {
    const found = partOf(cell);
    const grid = found && gridAround(found.part, found.kind);
    if (grid) return grid;
    if (isControl) return undefined;
    cell = cell.parentElement;
  }
  return undefined;
}

/** A calendar that has the keyboard itself, with no cell that has it. */
export function isCalendar(element: Element): boolean {
  if (element === document.body || element.matches(SKIP)) return false;
  const inside = element.getElementsByTagName("*");
  if (inside.length < 28 || inside.length > MOST_ELEMENTS) return false;
  const first = [...inside].find((each) => !each.matches(SKIP) && KINDS[0]!.is(ownText(each)));
  const grid = first && gridAround(first, KINDS[0]!);
  return grid !== undefined && element.contains(grid);
}
