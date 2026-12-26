/**
 * Finds calendars. They have no role of their own, so this counts the cells: a month
 * has days, a year has months, and a decade has years. A picked cell is a choice.
 */

/** Arabic, Hindi and others have digits of their own, always ten in a row. */
const plainDigits = (text: string) =>
  text.replace(/(?![0-9])\p{Nd}/gu, (digit) => {
    let value = 0;
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(digit.codePointAt(0)! - value - 1)))
      value += 1;
    return String(value);
  });
const plainText = (text: string) => plainDigits(text).replace(/\s+/g, " ").trim();
/** Without the text of the elements inside it. */
const ownText = (element: Element) =>
  plainText(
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
      String.raw`(?<!\p{L}|\d)(?:\d{1,2} )?tháng \d{1,2}(?:(?:,| năm)? \d{4})?(?!\d)`,
      String.raw`(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\b\.?)?(?![\d:])`,
      String.raw`(?<![\d:.])\d{1,2} ?[ap]\.?m\b\.?`,
      // The year is often left out, or short.
      String.raw`(?<!\p{L})${day}(?:${month})\.? \d{1,2}(?:st|nd|rd|th)?(?!\p{L}|\d)`,
      String.raw`(?<!\p{L}|\d)${day}\d{1,2}(?:st|nd|rd|th|\.|º)? (?:de |of )?(?:${month})(?!\p{L})\.?`,
      String.raw`(?<![\d./])\d{1,2}/(?:\d{1,2}/)?(?:\d{2}|\d{4})(?![\d./])`,
      String.raw`(?<![\d.])\d{4}\. ?\d{1,2}\. ?\d{1,2}\.?(?!\d)`,
    ].join("|"),
    "giu",
  );
  const result = { months, date };
  known.set(id, result);
  return result;
}

/** Dates and times. The button of a date field often repeats what was picked. */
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
/** The months with a number need no language, so a Chinese calendar on an English page counts too. */
const isMonthName = (text: string) =>
  names().months.has(text.toLowerCase().replace(/\.$/, "")) ||
  /^(?:1[0-2]|[1-9]) ?[月월]$/.test(text);
const KINDS: Kind[] = [
  { is: (text) => /^(?:0?[1-9]|[12]\d|3[01])[日일.]?$/.test(text), least: 28 },
  { is: isMonthName, least: 12 },
  { is: (text) => /^(?:1[89]|2[01])\d\d年?$/.test(text), least: 9 },
  { is: (text) => /^\d{4} ?[-–—] ?\d{4}$/.test(text), least: 9 },
];

/** A page can be very large, and nobody may notice that we look. */
const MOST_ELEMENTS = 1500;
const MOST_IN_A_CELL = 25;
const SKIP = "option,select,input,textarea,[contenteditable]";
const signature = (element: Element) => `${element.tagName} ${element.parentElement?.tagName}`;

/** The one element in here whose own text is a day, a month or a year. */
function partOf(cell: Element): { part: Element; kind: Kind; more: boolean } | undefined {
  // A row about one day or one year is not a cell.
  if (cell.matches("tr,[role=row]")) return undefined;
  const inside = cell.getElementsByTagName("*");
  if (inside.length > MOST_IN_A_CELL) return undefined;
  const parts = [cell, ...inside].filter((each) => !each.matches(SKIP));
  for (const kind of KINDS) {
    const found = parts.filter((each) => kind.is(ownText(each)));
    // The second one can be a count, such as three visits on the 17th.
    if (found.length === 0 || new Set(found.map(ownText)).size > 2) continue;
    const others = parts.filter((each) => !found.includes(each)).map(ownText);
    const rest = hideDates(others.join(" "), "").text;
    return { part: found[0]!, kind, more: /\p{L}{2}/u.test(rest) };
  }
  return undefined;
}

/** Page numbers and seats go on after 31. The numbers of the weeks also can, but not one after the other. */
function goesOn(texts: string[]): boolean {
  const numbers = texts.filter((text) => /^\d{1,3}\.?$/.test(text)).map(Number);
  return numbers.some(
    (number, at) =>
      number === 31 && numbers[at + 1] === 32 && [33, undefined].includes(numbers[at + 2]),
  );
}

/** "March", "March 2026", "março de 2026" or "2026年3月", and not a whole date, which many lists have. */
const isMonth = (text: string) =>
  text.length < 50 &&
  isMonthName(
    text
      // Some languages write a short word next to the year.
      .replace(/(?:(?<!\p{L})(?:de|del|năm) )?(?<!\d)\d{4}(?!\d)(?:[年년]| ?[гр]\.)?/iu, "")
      // Names in Hindi and others end in a mark that is no letter. Emoji have such marks too.
      .replace(/^[^\p{L}\d]+|[^\p{L}\p{M}\d][^\p{L}\d]*$/gu, ""),
  );
/** Whether something around it names the month, such as a heading, a button or a dropdown. */
function isDated(grid: Element): boolean {
  let around: Element | null = grid;
  for (let up = 0; around && around !== document.body && up < 6; up++) {
    const inside = around.getElementsByTagName("*");
    if (inside.length > MOST_ELEMENTS) return false;
    if ([...inside].some((each) => isMonth(ownText(each)))) return true;
    around = around.parentElement;
  }
  return false;
}

/** The smallest element around this that holds enough cells of the same make. */
function gridAround(part: Element, kind: Kind): Element | undefined {
  const make = signature(part);
  for (let each = part.parentElement; each; each = each.parentElement) {
    const inside = each.getElementsByTagName(part.tagName);
    if (inside.length > MOST_ELEMENTS) return undefined;
    if (inside.length < kind.least) continue;
    const alike = [...inside].filter((one) => signature(one) === make);
    const cells = alike.filter((one) => kind.is(ownText(one)));
    if (new Set(cells.map(ownText)).size < kind.least) continue;
    // A column of a table, with one in each row.
    const rows = cells.map((one) => one.closest("tr,[role=row]"));
    if (rows[0] && new Set(rows).size === cells.length) return undefined;
    return goesOn(alike.map(ownText)) ? undefined : each;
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
    // Films with their year and songs with their number are lists. A day can have a note.
    if (grid && (!found.more || (found.kind === KINDS[0] && isDated(grid)))) return grid;
    if (isControl) return undefined;
    cell = cell.parentElement;
  }
  return undefined;
}

/** A calendar that has the keyboard itself, with no cell that has it. */
export function isCalendar(element: Element): boolean {
  if (element === document.body || element.matches(SKIP)) return false;
  // A form with a calendar in it is more than a calendar.
  if (element.querySelector(SKIP)) return false;
  const inside = element.getElementsByTagName("*");
  if (inside.length < KINDS[0]!.least || inside.length > MOST_ELEMENTS) return false;
  const first = [...inside].find((each) => !each.matches(SKIP) && KINDS[0]!.is(ownText(each)));
  const grid = first && gridAround(first, KINDS[0]!);
  return grid !== undefined && element.contains(grid);
}
