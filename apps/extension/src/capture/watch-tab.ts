import { MAX_ADDRESS, MAX_CHOSEN } from "@bugmata/contract/rules";
import { cutText, MASKED, STACK_LIMIT, TEXT_LIMIT, visibleText } from "@bugmata/contract/text";
import type { LogEntry, NetworkRequest, Step } from "@bugmata/contract";
import { browser } from "wxt/browser";
import { calendarOf, hideDates, isCalendar } from "./calendar.ts";
import { FROM_PAGE, type PageMessage, RAW_STACK, RAW_TEXT, TO_PAGE } from "./channel.ts";
import { cleanAddress, cleanText, hideFields, TypedValues } from "./clean.ts";
import {
  activeOption,
  describeElement,
  dropdownOf,
  editorOf,
  fieldBehind,
  fieldValue,
  hidesChoice,
  type Found,
  valuesIn,
  isEditable,
  isEmpty,
  isSecretField,
  isUsable,
  maySayEmpty,
  movesCursor,
  optionText,
  placeTells,
  reportsChoice,
  rememberPasswords,
  usedElement,
} from "./element.ts";
import { isEditShortcut, isTextKey, leavesValue, mayEdit, nameOfKey } from "./keys.ts";
import type { Broadcast, Entry, Hidden, HelloAnswer, TabMessage } from "./messages.ts";

const SEND_EVERY = 200;
const MOST_FAILURES = 3;
const LONGEST_GOODBYE = 2000;
/** Moving the mouse less than this while pressing is a click. */
const DRAG_PIXELS = 10;
const SCROLL_PAUSE = 1000;
/** A scroll that comes later than this after a person did something is the page's own. */
const BY_HAND = 1000;
/** An editor that handles a key itself has drawn the change by then. */
const EDITOR_DRAWS = 50;
/** Until then an editor may still draw the text, and the page can already log it. */
const EDITOR_SETTLES = 2000;
/** The browser sends a click of its own this soon after a drag, and after Enter in a form. */
const SAME_PRESS = 50;
/** A list closes, or a page answers with one more click, this soon after a choice. */
const SAME_CHOICE = 300;

const none = (): Hidden => ({ headers: 0, inputs: 0, urls: 0, secrets: 0 });
/** Times are absolute until we know when the recording started. */
type Draft = {
  kind: Entry["kind"];
  data: Record<string, unknown>;
  hidden: Hidden;
  chosen?: string | undefined;
};
type StepDraft = Partial<Step> & { action: Step["action"]; t_ms: number };

const place = (event: MouseEvent): [number, number] => [
  Math.round(event.clientX),
  Math.round(event.clientY),
];
function isInside(element: Element, { clientX, clientY }: MouseEvent): boolean {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
}

/** Whether this can only be meant to change the text of a field. */
function isEdit(event: Event): boolean {
  if (event instanceof KeyboardEvent) return isTextKey(event) || isEditShortcut(event);
  if (event.type === "cut") return true;
  // Enter has a step of its own, and a format such as bold is no text.
  if (event instanceof InputEvent)
    return /^(?:insert(?!Paragraph|LineBreak)|delete|history)/.test(event.inputType);
  // An image can be a file to upload.
  return (
    event.type === "paste" &&
    (event as ClipboardEvent).clipboardData?.types.includes("text/plain") === true
  );
}

/** Whether this deletes text. A field can also be empty because the page took the text out. */
function isDeletion(event: Event): boolean {
  if (event instanceof KeyboardEvent) return /^(?:Backspace|Delete)$/.test(event.key);
  return (
    event.type === "cut" || (event instanceof InputEvent && event.inputType.startsWith("delete"))
  );
}

const isText = (value: unknown) => typeof value === "string";
const areHeaders = (value: unknown) =>
  Array.isArray(value) &&
  value.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isText));
/** The page can send this event too, with anything in it. */
function isWell(message: PageMessage): boolean {
  if (message?.type === "log") {
    return isText(message.text) && (message.stack === undefined || isText(message.stack));
  }
  if (message?.type === "request") {
    return isText(message.method) && isText(message.url) && areHeaders(message.headers);
  }
  if (message?.type === "answer") {
    return (
      (message.headers === undefined || areHeaders(message.headers)) &&
      (message.error === undefined || isText(message.error))
    );
  }
  return message?.type === "moved";
}

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function watchTab(onEnd: () => void): void {
  const typed = new TypedValues();
  const isTop = window === window.top;
  const prefix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (part) =>
    part.toString(16).padStart(2, "0"),
  ).join("");
  const waiting = new Map<string, Draft>();
  const frames = new Set<string>();
  const toldFrames = new Set<string>();
  const cleanups: (() => void)[] = [];
  let session: HelloAnswer | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let entries = 0;
  /** What we sent and the background does not have yet, by the number of the message. */
  const onTheWay = new Map<number, { sent: [string, Draft][]; newFrames: string[] }>();
  /** The last message with this entry, because an entry can change and go out again. */
  const newest = new Map<string, number>();
  let messages = 0;
  let failures = 0;
  let again: ReturnType<typeof setTimeout> | undefined;

  // ---- Sending -------------------------------------------------------------

  const newKey = () => `${prefix}-${String(++entries).padStart(6, "0")}`;

  function put(key: string, draft: Draft, now = false): void {
    waiting.set(key, draft);
    if (now) send();
    else timer ??= setTimeout(send, SEND_EVERY);
  }

  function finishEntry([key, { kind, data, hidden, chosen }]: [string, Draft]): Entry {
    const from = session!.startedAt;
    const time = (at: unknown) => Math.max(0, Math.round(Number(at) - from));
    const copy = { ...data };
    for (const name of ["t_ms", "until_ms", "start_ms", "end_ms"]) {
      if (copy[name] !== undefined) copy[name] = time(copy[name]);
    }
    const all = { ...hidden };
    for (const side of ["request_headers", "response_headers"]) {
      const headers = copy[side] as [string, string][] | undefined;
      if (!headers) continue;
      const kept = headers.filter(([name]) => session!.headers.includes(name.toLowerCase()));
      all.headers += headers.length - kept.length;
      copy[side] = Object.fromEntries(
        kept.map(([name, value]) => {
          const cleaned = cleanText(value.slice(0, RAW_TEXT), typed);
          all.urls += cleaned.urls;
          all.secrets += cleaned.secrets;
          return [name.toLowerCase(), cutText(visibleText(cleaned.text), TEXT_LIMIT).text];
        }),
      );
    }
    return { key, kind, data: copy, hidden: all, ...(chosen && { chosen }) } as unknown as Entry;
  }

  function send(): void {
    clearTimeout(timer);
    timer = undefined;
    if (!session || ended) return;
    for (const frame of document.querySelectorAll<HTMLIFrameElement>("iframe,frame")) {
      const address = URL.parse(frame.src, document.baseURI);
      if (address && /^https?:$/.test(address.protocol)) frames.add(address.origin);
    }
    const newFrames = [...frames].filter((frame) => !toldFrames.has(frame));
    if (waiting.size === 0 && newFrames.length === 0) return;
    const sent = [...waiting];
    const message: TabMessage = {
      type: "entries",
      recording: session.id,
      entries: sent.map(finishEntry),
      frames: newFrames,
    };
    waiting.clear();
    for (const frame of newFrames) toldFrames.add(frame);
    messages += 1;
    const number = messages;
    onTheWay.set(number, { sent, newFrames });
    for (const [key] of sent) newest.set(key, number);
    try {
      browser.runtime.sendMessage(message).then(
        (taken) => (taken ? arrived(number) : failed(number, false)),
        () => failed(number, true),
      );
    } catch {
      // The extension was updated or removed, and nobody listens anymore.
      end();
    }
  }

  function arrived(number: number): void {
    failures = 0;
    for (const [key] of onTheWay.get(number)?.sent ?? []) {
      if (newest.get(key) === number) newest.delete(key);
    }
    onTheWay.delete(number);
  }

  /** Lets the entries of a message wait again, except those that have changed since then. */
  function takeBack(number: number): void {
    const { sent, newFrames } = onTheWay.get(number)!;
    onTheWay.delete(number);
    for (const [key, draft] of sent) {
      if (newest.get(key) === number && !waiting.has(key)) waiting.set(key, draft);
    }
    for (const frame of newFrames) toldFrames.delete(frame);
  }

  /** The browser can stop the background in the middle of a message, and starts it for the next. */
  function failed(number: number, isGone: boolean): void {
    if (ended || !onTheWay.has(number)) return;
    // Several messages can fail at once, and that counts as one time.
    if (!again && ++failures > MOST_FAILURES) {
      onTheWay.delete(number);
      if (isGone) end();
      return;
    }
    takeBack(number);
    again ??= setTimeout(() => {
      again = undefined;
      send();
    }, SEND_EVERY);
  }

  // ---- Steps ---------------------------------------------------------------

  interface LastStep {
    element: Element | undefined;
    key: string;
    step: StepDraft;
    hidden: Hidden;
    chosen: string | undefined;
  }
  let last: LastStep | undefined;

  /** The one step for keys on a control with a hidden choice, until something else happens. */
  let quiet: (LastStep & { isBeforePress?: boolean }) | undefined;

  const calendars = new WeakSet<Element>();
  function calendarAt(element: Element): Element | undefined {
    const calendar = calendarOf(element, isUsable(element));
    if (calendar) calendars.add(calendar);
    return calendar;
  }

  function named(element: Element | undefined, hidden: Hidden): Partial<Step> {
    if (!element) return {};
    // The name of a day, and that of its month, is what someone chose.
    if (calendars.has(element) || calendarAt(element)) return { role: "grid" };
    let found: Found = {};
    try {
      found = describeElement(element);
    } catch {
      // A step without a name is still a step.
    }
    const { name, ...others } = found;
    if (!name) return others;
    const own = hideFields(name, valuesIn(element));
    const dates = hideDates(own.text, MASKED);
    const cleaned = cleanText(dates.text, typed);
    hidden.secrets += cleaned.secrets + own.count;
    hidden.inputs += dates.count;
    hidden.urls += cleaned.urls;
    return { ...others, name: cutText(visibleText(cleaned.text), TEXT_LIMIT).text };
  }

  function step(
    element: Element | undefined,
    fields: StepDraft,
    hidden = none(),
    chosen?: string,
    names = named(element, hidden),
  ): void {
    const data = { ...names, ...fields };
    // A page can scroll, move or change a text with each key, and that must not count them.
    const isCaused =
      fields.action === "scroll" ||
      fields.action === "navigate" ||
      (fields.action === "type" && element === quiet?.element);
    if (!isCaused) quiet = undefined;
    last = { element, key: newKey(), step: data, hidden, chosen };
    put(last.key, { kind: "step", data, hidden, chosen }, true);
  }

  function update(fields: Partial<Step>, now = false): void {
    if (!last) return;
    Object.assign(last.step, fields);
    putAgain(last, now);
  }

  function putAgain({ key, step: data, hidden, chosen }: LastStep, now = false): void {
    put(key, { kind: "step", data, hidden, chosen }, now);
  }

  /**
   * Says that keys were used on a control with a hidden choice, but not which or how many,
   * because together they would give the choice away.
   */
  function onQuietKey(control: Element): void {
    // Some pages draw a new control for each key, so another element is no other control.
    // A radio button has a name in the report, so each one counts.
    if (quiet && (quiet.element === control || !control.matches("[role=radio]"))) return;
    step(control, { action: "key", t_ms: Date.now() });
    quiet = last;
  }

  let byHand = 0;
  let enterAt = 0;
  let enterIn: Element | undefined;
  let dragEnd = 0;
  /** Where the last press made a choice. */
  let chosenAt: string | undefined;

  function onClick(event: MouseEvent): void {
    const element = usedElement(event);
    if (!element || event.timeStamp - dragEnd < SAME_PRESS) return;
    // The control of a label gets a click of its own.
    if (element instanceof HTMLLabelElement && element.control) {
      const target = event.composedPath()[0];
      if (target instanceof Element && (placeTells(target) || calendarAt(target)))
        chosenAt = String(place(event));
      return;
    }
    if (element instanceof HTMLOptionElement) return;
    // Enter in a field also presses the button of its form.
    if (event.detail === 0 && event.timeStamp - enterAt < SAME_PRESS && element !== enterIn) return;
    // Choosing from a list ends with one more click on it.
    if (
      last?.element === element &&
      last.step.action === "select" &&
      Date.now() - last.step.t_ms < SAME_CHOICE
    )
      return;
    const isOption = element.matches("[role=option]");
    const calendar = isOption ? undefined : calendarAt(element);
    if (isOption || calendar) {
      chosenAt = String(place(event));
      return calendar
        ? onChoice(fieldBehind(calendar) ?? calendar)
        : onChoice(dropdownOf(element), element);
    }
    const tells = placeTells(element);
    if (tells) chosenAt = String(place(event));
    step(element, {
      action: "click",
      t_ms: Date.now(),
      // A press of Enter also makes a click, at no place.
      ...((event.clientX || event.clientY) &&
        !tells &&
        // A label around a calendar or a list passes the click on a choice on to its field.
        String(place(event)) !== chosenAt && { at: place(event) }),
    });
  }

  /** What QA can reveal later, after the filter for secrets. Undefined when nothing is left. */
  function choiceOf(options: Iterable<Element>): string | undefined {
    const cleaned = visibleText(cleanText(optionText(options), typed).text).trim();
    const { text } = cutText(cleaned, MAX_CHOSEN);
    // A comma can be an option, but between two masks it says nothing.
    const left = text.replaceAll(MASKED, "").trim();
    return left && (left === text || /[^\s\p{P}]/u.test(left)) ? text : undefined;
  }

  /** The report says that someone chose, and on which dropdown, but not what. */
  function onChoice(dropdown: Element, option?: Element): void {
    const now = Date.now();
    const chosen = option && choiceOf([option]);
    // Some pages answer Enter with a click on the option.
    if (
      last?.element === dropdown &&
      last.step.action === "select" &&
      now - last.step.t_ms < SAME_CHOICE &&
      last.chosen === chosen
    )
      return;
    // The choice says more than the keys that led to it, so it takes the place of their step.
    // With the mouse, it can also be a choice somewhere else.
    if (quiet && (!quiet.isBeforePress || quiet.element === dropdown)) {
      const hidden = { ...none(), inputs: 1 };
      const data: StepDraft = {
        ...named(dropdown, hidden),
        action: "select",
        t_ms: now,
        value: MASKED,
      };
      last = { element: dropdown, key: quiet.key, step: data, hidden, chosen };
      quiet = undefined;
      return put(last.key, { kind: "step", data, hidden, chosen }, true);
    }
    step(
      dropdown,
      { action: "select", t_ms: now, value: MASKED },
      { ...none(), inputs: 1 },
      chosen,
    );
  }

  /**
   * Rich text editors often handle a key, a paste or a cut themselves and cancel it. The
   * browser then never says that the text changed, so we look at the field a moment later.
   */
  let edit:
    | {
        element: HTMLElement;
        at: number;
        before: string;
        /** Those that change the text, whoever carries them out. */
        events: Event[];
        deletes: boolean;
        wasEmpty: boolean;
        /** Asked before the page reacts, because it can close its list of suggestions. */
        maySay: boolean;
        /** Scrolls since then. Their steps wait, so that they never come before the text. */
        scrolls: (() => void)[];
        timer: ReturnType<typeof setTimeout>;
      }
    | undefined;

  let edited: { element: HTMLElement; at: number; key: string | undefined } | undefined;

  function onEdit(event: Event): void {
    const used = usedElement(event);
    const element = used && editorOf(used);
    if (event.type === "paste" && element && isEditable(element)) {
      const text = (event as ClipboardEvent).clipboardData?.getData("text/plain");
      if (text) typed.keep(text, isSecretField(element));
    }
    if (edit && edit.element === element && event.type !== "keydown") {
      if (isEdit(event)) edit.events.push(event);
      edit.deletes ||= isDeletion(event);
      return;
    }
    finishEdit();
    if (!element || !isEditable(element) || element.matches("input:read-only,textarea:read-only"))
      return;
    // Enter has a step of its own.
    if (event instanceof InputEvent && /^insert(?:Paragraph|LineBreak)$/.test(event.inputType))
      return;
    // So have Tab and others, and arrows can move a hidden choice.
    if (event instanceof KeyboardEvent && !isTextKey(event) && !mayEdit(event)) return;
    const at = Date.now();
    const key =
      event instanceof KeyboardEvent
        ? event.key
        : event instanceof InputEvent
          ? (event.data ?? undefined)
          : undefined;
    edited = { element, at, key };
    edit = {
      element,
      at,
      before: fieldValue(element),
      events: isEdit(event) ? [event] : [],
      deletes: isDeletion(event),
      wasEmpty: isEmpty(element),
      maySay: maySayEmpty(element),
      scrolls: [],
      timer: setTimeout(finishEdit, EDITOR_DRAWS),
    };
  }

  function finishEdit(): void {
    if (!edit) return;
    const { element, at, before, events, deletes, wasEmpty, maySay, scrolls, timer: waits } = edit;
    clearTimeout(waits);
    edit = undefined;
    // Some editors keep their text elsewhere, so a change that they took over counts too.
    // An `<input>` keeps its own, and there the page may only have refused a key.
    const isHandled =
      !(element instanceof HTMLInputElement) && events.some((event) => event.defaultPrevented);
    try {
      if (!isHandled && fieldValue(element) === before) return;
      readAgain(element);
      // Some editors keep their text elsewhere. Their field was empty all the time, or it is a
      // `<textarea>` that takes the keys and is emptied after each one.
      const isKnown =
        (!wasEmpty || (last?.element === element && last.step.left_empty === true)) &&
        !(isHandled && element instanceof HTMLTextAreaElement);
      onTyping(element, at, maySay && deletes && isKnown && isEmpty(element));
    } catch (error) {
      console.debug("bugmata missed something:", error);
    } finally {
      for (const scroll of scrolls) scroll();
    }
  }

  /** After a change that the browser did not tell us about. */
  const readAgain = (element: Element) =>
    typed.set(element, fieldValue(element), isSecretField(element), {
      person: false,
      key: edited?.key,
    });

  function onInput(event: Event): void {
    // Without a key or another sign of a person before it, the page did this.
    const byPerson = edit;
    const scrolls = edit?.scrolls ?? [];
    if (edit) clearTimeout(edit.timer);
    edit = undefined;
    const element = usedElement(event);
    if (!element || !isEditable(element)) {
      if (element instanceof HTMLInputElement && element.type === "range") onTyping(element);
      return;
    }
    // The page has not seen this event yet, so the field holds just what the person typed.
    typed.set(element, fieldValue(element), isSecretField(element), { person: true });
    const inputType = event instanceof InputEvent ? event.inputType : "";
    // An editor that keeps its text elsewhere puts the selected part in a `<textarea>` for a
    // cut or a menu. An empty one then says nothing about the text, but after these keys it does.
    const isWhole =
      !(element instanceof HTMLTextAreaElement) ||
      inputType.startsWith("history") ||
      edited?.key === "Backspace" ||
      edited?.key === "Delete";
    // A page can also delete the text after another key.
    const isDeleted =
      byPerson?.element === element &&
      byPerson.maySay &&
      isWhole &&
      (byPerson.deletes || inputType.startsWith("history")) &&
      !inputType.startsWith("insert");
    // The time of the key, because a scroll can come between it and this event.
    const at = byPerson?.element === element ? byPerson.at : Date.now();
    onTyping(element, at, isDeleted && isEmpty(element));
    const typing = last;
    if (!typing?.step.left_empty) return;
    // Some pages put a text such as "0" back at once.
    setTimeout(() => {
      const isLast = last === typing || (scrolls.length > 0 && last?.step.action === "scroll");
      if (ended || !isLast || isEmpty(element)) return;
      delete typing.step.left_empty;
      putAgain(typing);
    }, EDITOR_DRAWS);
  }

  function onTyping(element: Element, now = Date.now(), leftEmpty = false): void {
    const mark = leftEmpty && maySayEmpty(element) && { left_empty: true as const };
    if (last?.element === element && last.step.action === "type") {
      const { keystrokes } = last.step;
      delete last.step.left_empty;
      update({ until_ms: now, ...(keystrokes && { keystrokes: keystrokes + 1, ...mark }) });
      return;
    }
    const hidden = { ...none(), inputs: 1 };
    step(
      element,
      {
        action: "type",
        t_ms: now,
        until_ms: now,
        value: MASKED,
        // On a slider, the number of changes says how far it moved.
        ...(!hidesChoice(element) && !isSecretField(element) && { keystrokes: 1 }),
        ...mark,
      },
      hidden,
    );
  }

  function onChange(event: Event): void {
    const element = event.composedPath()[0];
    const used = usedElement(event);
    if (used?.matches("[role=option]")) return onChoice(dropdownOf(used), used);
    const fields: Partial<StepDraft> | undefined =
      element instanceof HTMLSelectElement
        ? { action: "select", value: MASKED }
        : element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type)
          ? { action: "check", checked: element.checked }
          : element instanceof HTMLInputElement && element.type === "file"
            ? { action: "upload" }
            : undefined;
    if (!fields) return;
    const chosen =
      element instanceof HTMLSelectElement ? choiceOf(element.selectedOptions) : undefined;
    // A closed dropdown changes with every arrow press, and their number gives the choice away.
    if (fields.value && last?.element === element && last?.step.action === "select") {
      last.chosen = chosen;
      return update({ until_ms: Date.now() });
    }
    // The click that did it says the same, so this takes its place.
    if (last?.element === element && last?.step.action === "click") {
      if (fields.value) last.hidden.inputs += 1;
      last.chosen = chosen;
      return update(fields, true);
    }
    const hidden = { ...none(), inputs: fields.value ? 1 : 0 };
    step(element as Element, { t_ms: Date.now(), ...fields } as StepDraft, hidden, chosen);
  }

  /** In some calendars the whole month has the keyboard, and not the day. */
  function keyboardCalendar(element: Element): Element | undefined {
    if (!isCalendar(element)) return undefined;
    calendars.add(element);
    return element;
  }

  function onKey(event: KeyboardEvent): void {
    byHand = event.timeStamp;
    // While someone composes a word, such as in Japanese, arrows and Enter pick what is typed.
    if (event.repeat || event.isComposing || event.keyCode === 229) return;
    if (
      /^(?:Shift|Control|Alt|AltGraph|Meta|CapsLock|Dead|Process|Unidentified|Fn.*)$/.test(
        event.key,
      )
    )
      return;
    const element = usedElement(event);
    const key = nameOfKey(event);
    // Alt+Tab goes to another program.
    if (!element || (event.key === "Tab" && !key)) return;
    // Enter there also presses the button of the form, and that click is the step.
    if (isSecretField(element)) return;
    const isTyped = isEditable(element);
    if (isTyped && event.key === "Enter") {
      enterAt = event.timeStamp;
      enterIn = element;
    }
    const calendar = isTyped ? undefined : (calendarAt(element) ?? keyboardCalendar(element));
    if (calendar) {
      if (event.key === "Enter" || event.key === " ")
        return onChoice(fieldBehind(calendar) ?? calendar);
      if (key && leavesValue(key)) step(calendar, { action: "key", t_ms: Date.now(), key });
      else onQuietKey(fieldBehind(calendar) ?? calendar);
      return;
    }
    const option = activeOption(element);
    if (option && (event.key === "Enter" || (event.key === " " && !isTyped))) {
      enterAt = event.timeStamp;
      enterIn = element;
      return onChoice(dropdownOf(option), option);
    }
    // A click follows, but only on the browser's own controls.
    if (event.key === " " && element.matches("button,input,summary") && !isTyped) return;
    if (event.key === "Enter" && element.matches("button,input,summary,a[href]") && !isTyped)
      return;
    const fields: StepDraft = { action: "key", t_ms: Date.now(), ...(key && { key }) };
    if (isTyped || hidesChoice(element)) {
      // Enter with another key held down can send a form, so it counts without its name.
      if (leavesValue(key) || event.key === "Enter") return step(element, fields);
      if (isTyped && key && movesCursor(element, key)) return step(element, fields);
      // The rest is a part of typing.
      if (isTyped && (!key || isTextKey(event))) return;
      // The browser reports a choice in its own controls, so there the report has a step.
      if (reportsChoice(element)) return;
      return onQuietKey(element.matches("[role=option]") ? dropdownOf(element) : element);
    }
    const known = element === document.body || element === document.documentElement;
    step(known ? undefined : element, fields);
  }

  let scrolled: { target: EventTarget | null; at: number } | undefined;
  function onScroll(event: Event): void {
    if (event.timeStamp - byHand > BY_HAND) return;
    byHand = event.timeStamp;
    const { target } = event;
    const now = Date.now();
    if (!edit) return onScrolled(target, now);
    // The name is from now. Once the page has redrawn the element, we no longer see that it was
    // a part of an editor, and its name would be the text in it.
    const hidden = none();
    const names = named(target instanceof Element ? target : undefined, hidden);
    edit.scrolls.push(() => {
      if (names.name) {
        // The page can show the new text there too, and only now do we know that text.
        const cleaned = cleanText(names.name, typed);
        names.name = cleaned.text;
        hidden.secrets += cleaned.secrets;
        hidden.urls += cleaned.urls;
      }
      onScrolled(target, now, hidden, names);
    });
  }

  function onScrolled(
    target: EventTarget | null,
    now: number,
    hidden?: Hidden,
    names?: Partial<Step>,
  ): void {
    const goesOn =
      last?.step.action === "scroll" &&
      scrolled?.target === target &&
      now - scrolled.at < SCROLL_PAUSE;
    scrolled = { target, at: now };
    if (goesOn) return update({ until_ms: now });
    const element = target instanceof Element ? target : undefined;
    step(element, { action: "scroll", t_ms: now, until_ms: now }, hidden, undefined, names);
  }

  let pressed:
    | { element: Element; at: [number, number]; time: number; selection: string }
    | undefined;
  function onPress(event: PointerEvent): void {
    byHand = event.timeStamp;
    chosenAt = undefined;
    if (quiet) quiet.isBeforePress = true;
    const element = usedElement(event);
    pressed =
      element && event.isPrimary && event.button === 0
        ? { element, at: place(event), time: Date.now(), selection: String(getSelection()) }
        : undefined;
  }

  function onDragEnd(event: MouseEvent): void {
    byHand = event.timeStamp;
    const from = pressed;
    pressed = undefined;
    if (!from) return;
    const moved = Math.hypot(event.clientX - from.at[0], event.clientY - from.at[1]);
    if (event.type === "pointerup") {
      if (moved < DRAG_PIXELS) return;
      if (isEditable(from.element) || from.element.matches("input[type=range]")) return;
      const selection = String(getSelection());
      if (selection && selection !== from.selection) return;
      // The hand slipped a little on a button, which is still a click.
      if (isUsable(from.element) && isInside(from.element, event)) return;
    }
    dragEnd = event.timeStamp;
    step(from.element, {
      action: "drag",
      t_ms: from.time,
      until_ms: Date.now(),
      ...(!hidesChoice(from.element) &&
        !placeTells(from.element) &&
        !calendarAt(from.element) && { at: from.at }),
    });
  }

  function onDrop(event: DragEvent): void {
    if (!event.dataTransfer?.files.length) return;
    step(usedElement(event), { action: "upload", t_ms: Date.now(), at: place(event) });
  }

  let shown = "";
  /** Every time is the start of the load, so that the click before it comes first. */
  function onMoved(time: number, replaced = false): void {
    if (!isTop) return;
    const { text, urls } = cleanAddress(location.href, typed);
    // Some pages rewrite their address with every key that someone presses.
    if (replaced && text === shown) return;
    shown = text;
    step(undefined, { action: "navigate", t_ms: time, url: text }, { ...none(), urls });
  }

  // ---- What the page did ---------------------------------------------------

  const open = new Map<number, { key: string; data: Partial<NetworkRequest>; hidden: Hidden }>();

  function onPageMessage(event: Event): void {
    const now = Date.now();
    let message: PageMessage;
    try {
      message = JSON.parse(String((event as CustomEvent).detail)) as PageMessage;
    } catch {
      return;
    }
    if (!isWell(message)) return;
    // The page may name the new text before we looked at it.
    if (edited && now - edited.at < EDITOR_SETTLES) readAgain(edited.element);
    if (message.type === "moved") return onMoved(now, message.replaced);
    if (message.type === "log") return onLog(message, now);
    if (message.type === "request") {
      const { text, urls } = cleanAddress(message.url, typed);
      const request = {
        key: newKey(),
        data: {
          start_ms: now,
          method: message.method,
          url: cutText(visibleText(text), MAX_ADDRESS).text,
          request_headers: message.headers as never,
        },
        hidden: { ...none(), urls },
      };
      open.set(message.id, request);
      return put(request.key, { kind: "request", data: request.data, hidden: request.hidden });
    }
    const request = open.get(message.id);
    if (message.type !== "answer" || !request) return;
    open.delete(message.id);
    const error = message.error === undefined ? undefined : cleanText(message.error, typed);
    request.hidden.secrets += error?.secrets ?? 0;
    Object.assign(request.data, {
      end_ms: now,
      ...(message.status && { status: message.status }),
      ...(error && { error: cutText(visibleText(error.text), TEXT_LIMIT).text }),
      ...(message.headers && { response_headers: message.headers }),
    });
    put(request.key, { kind: "request", data: request.data, hidden: request.hidden });
  }

  function onLog(message: Extract<PageMessage, { type: "log" }>, now: number): void {
    const text = cleanText(message.text, typed);
    // Lines of an extension say nothing about the page.
    const lines = message.stack
      ?.split("\n")
      .filter((line) => !/(?:chrome|moz)-extension:\/\//.test(line))
      .join("\n");
    const stack = lines ? cleanText(lines, typed) : undefined;
    const shortText = cutText(visibleText(text.text), TEXT_LIMIT);
    const shortStack = stack && cutText(visibleText(stack.text), STACK_LIMIT);
    const data: LogEntry = {
      t_ms: now,
      kind: message.kind,
      text: shortText.text,
      ...(shortStack && { stack: shortStack.text }),
      truncated:
        shortText.truncated ||
        shortStack?.truncated === true ||
        message.text.length >= RAW_TEXT ||
        (message.stack?.length ?? 0) >= RAW_STACK,
    };
    put(newKey(), {
      kind: "log",
      data: data as never,
      hidden: {
        ...none(),
        urls: text.urls + (stack?.urls ?? 0),
        secrets: text.secrets + (stack?.secrets ?? 0),
      },
    });
  }

  // ---- Start and end -------------------------------------------------------

  function listen(target: EventTarget, name: string, listener: (event: never) => void): void {
    const guarded = (event: Event) => {
      // What the page does by itself is not a step of a person.
      if (!event.isTrusted && name !== FROM_PAGE) return;
      try {
        listener(event as never);
      } catch (error) {
        console.debug("bugmata missed something:", error);
      }
    };
    const options = { capture: true, passive: true };
    target.addEventListener(name, guarded, options);
    cleanups.push(() => target.removeEventListener(name, guarded, options));
  }

  /** A page that slept can still have something of a recording that ended in the meantime. */
  function forgetBefore(startedAt: number): void {
    const isOld = (data: Partial<Step> | Partial<NetworkRequest>) =>
      Number("start_ms" in data ? data.start_ms : (data as Partial<Step>).t_ms) < startedAt;
    for (const [key, { data }] of waiting) if (isOld(data)) waiting.delete(key);
    for (const [id, { data }] of open) if (isOld(data)) open.delete(id);
  }

  let isGreeted = false;
  async function hello(tries = 0): Promise<void> {
    let answer: HelloAnswer | null | undefined;
    try {
      answer = await browser.runtime.sendMessage({ type: "hello" } satisfies TabMessage);
    } catch {
      if (tries === MOST_FAILURES) return end();
      await pause(SEND_EVERY);
      return ended ? undefined : hello(tries + 1);
    }
    // This tab is not the one that QA records, or the recording is over.
    if (!answer) return end();
    const isNew = !isGreeted;
    isGreeted = true;
    forgetBefore(answer.startedAt);
    session = answer;
    if (isNew && performance.timeOrigin > answer.startedAt) {
      const steps = [...waiting];
      waiting.clear();
      onMoved(performance.timeOrigin);
      for (const [key, draft] of steps) waiting.set(key, draft);
    }
    send();
  }

  const onMessage = (message: Broadcast, _: unknown, reply: (answer: unknown) => void) => {
    if (message.type === "are_you_there" && isTop) reply(true);
    if (message.type === "finish_tab") {
      if (!message.keep) end();
      const left = leave().catch(console.debug);
      if (isTop) {
        void left.then(() => reply(true));
        // Keeps the connection open until the answer is there.
        return true;
      }
    }
    return undefined;
  };

  /** Waits until the background has everything, but not for long, because we have to leave. */
  async function leave(): Promise<void> {
    try {
      if (ended) return;
      finishEdit();
      // What happens from here on is not a part of it, and the next recording can begin.
      quit();
      send();
      const until = Date.now() + LONGEST_GOODBYE;
      // Someone can also stop so soon that we don't know yet which recording this is.
      const isDone = () => ended || (session && waiting.size === 0 && onTheWay.size === 0);
      while (!isDone() && Date.now() < until) await pause(20);
    } finally {
      end();
    }
  }

  let hasQuit = false;
  /** Stops watching. What we have can still go out. */
  function quit(): void {
    if (hasQuit) return;
    hasQuit = true;
    for (const cleanup of cleanups) cleanup();
    window.dispatchEvent(new CustomEvent(TO_PAGE));
    onEnd();
  }

  let ended = false;
  function end(): void {
    ended = true;
    clearTimeout(timer);
    clearTimeout(again);
    quit();
  }

  rememberPasswords();
  for (const name of ["pointerdown", "keydown", "focusin"]) listen(window, name, rememberPasswords);
  listen(window, FROM_PAGE, onPageMessage);
  listen(window, "click", onClick);
  // Before the other listeners, so that the steps stay in their order.
  for (const name of ["keydown", "beforeinput", "paste", "cut", "drop"])
    listen(window, name, onEdit);
  listen(window, "pointerdown", finishEdit);
  listen(window, "input", (event: Event) => {
    const scrolls = edit?.scrolls ?? [];
    try {
      onInput(event);
    } finally {
      for (const scroll of scrolls) scroll();
    }
  });
  listen(window, "change", onChange);
  listen(window, "keydown", onKey);
  listen(window, "scroll", onScroll);
  listen(window, "wheel", (event: Event) => void (byHand = event.timeStamp));
  listen(window, "touchmove", (event: Event) => void (byHand = event.timeStamp));
  listen(window, "pointerdown", onPress);
  listen(window, "pointermove", (event: PointerEvent) => {
    if (event.buttons) byHand = event.timeStamp;
  });
  listen(window, "pointerup", onDragEnd);
  // The browser drags the element itself and sends no more pointer events.
  listen(window, "dragend", onDragEnd);
  listen(window, "drop", onDrop);
  listen(window, "popstate", () => onMoved(Date.now()));
  listen(window, "hashchange", () => onMoved(Date.now(), true));
  listen(window, "load", () => send());
  listen(window, "pagehide", () => {
    finishEdit();
    send();
  });
  listen(window, "pageshow", (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    // The page was only asleep. The recording may be over since then, or another one is on.
    // A message that was on its way when it fell asleep never gets an answer.
    for (const number of onTheWay.keys()) takeBack(number);
    session = undefined;
    // What someone does now is a step of its own, because the one before can be from then.
    last = undefined;
    quiet = undefined;
    onMoved(Date.now());
    void hello();
  });
  browser.runtime.onMessage.addListener(onMessage as never);
  cleanups.push(() => browser.runtime.onMessage.removeListener(onMessage as never));
  void hello();
}
