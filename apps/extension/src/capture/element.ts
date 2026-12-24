/** Finds what a person used on a page, and says it in a way that finds it again. */
import { computeAccessibleName, getRole } from "dom-accessibility-api";

const USABLE =
  "a[href],button,input,select,textarea,summary,option,label,[contenteditable]:not([contenteditable=false]),[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=combobox],[role=textbox],[role=searchbox],[role=slider],[role=spinbutton],[role=treeitem],[role=gridcell]";

export interface Found {
  role?: string;
  /** Not cleaned yet. */
  name?: string;
  nth?: number;
  of?: number;
}

/** The element that an event is about: the button, and not the icon inside it. */
export function usedElement(event: Event): Element | undefined {
  const path = event.composedPath().filter((each): each is Element => each instanceof Element);
  const used = path.find((element) => element.matches(USABLE)) ?? path[0];
  // Everything in an option says what someone chose, such as a checkbox or its label.
  const option = path.find((element) => element.matches("[role=option]"));
  return option && !(used && isEditable(used)) ? option : used;
}

const NOT_TEXT = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Some code editors hold their text here and not in the page. Only Chrome has it. */
const editContextOf = (element: Element) =>
  (element as Element & { editContext?: { text: string } | null }).editContext;
export const fieldValue = (element: Element): string =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
    ? element.value
    : (editContextOf(element)?.text ?? element.textContent ?? "");
export function isEditable(element: Element): element is HTMLElement {
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) return !NOT_TEXT.has(element.type);
  return element instanceof HTMLElement && (element.isContentEditable || !!editContextOf(element));
}

/** The whole editor. A cut or a paste happens on what is at the cursor, such as a link in it. */
export function editorOf(element: Element): Element {
  let editor = element;
  if (element.matches("input,textarea")) return element;
  while (
    editor instanceof HTMLElement &&
    editor.isContentEditable &&
    editor.parentElement?.isContentEditable
  )
    editor = editor.parentElement;
  return editor;
}

export const isUsable = (element: Element) => element.matches(USABLE);

/** The page writes this too, so only what the standard knows goes into a report. */
const ROLES = new Set(
  "alert alertdialog application article banner blockquote button caption cell checkbox code columnheader combobox complementary contentinfo definition dialog document feed figure form grid gridcell group heading img image insertion link list listbox listitem log main mark math menu menubar menuitem menuitemcheckbox menuitemradio meter navigation note option paragraph progressbar radio radiogroup region row rowgroup rowheader scrollbar search searchbox separator slider spinbutton status switch tab table tablist tabpanel term textbox time timer toolbar tooltip tree treegrid treeitem".split(
    " ",
  ),
);

function roleOf(element: Element): string | undefined {
  if (element instanceof HTMLInputElement) {
    if (element.type === "password") return "textbox";
    // The list of the browser has no role for it, but people see a button.
    if (element.type === "file" && !element.hasAttribute("role")) return "button";
  }
  const role = getRole(element);
  if (role) return ROLES.has(role) ? role : undefined;
  return isEditable(element) ? "textbox" : undefined;
}

const seenPasswords = new WeakSet<Element>();
/** A page can show the text of a password field, and it has to stay one. So this looks before the page reacts. */
export function rememberPasswords(event?: Event): void {
  const roots = (event?.composedPath() ?? []).filter((each) => each instanceof ShadowRoot);
  for (const root of [document, ...roots]) {
    for (const field of root.querySelectorAll("input[type=password]")) seenPasswords.add(field);
  }
}

/** A field where even the number of presses is a secret. */
export function isSecretField(element: Element): boolean {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement))
    return false;
  // Such as the box for "Show password".
  if (!isEditable(element)) return false;
  if (element.type === "password" || seenPasswords.has(element)) return true;
  // Some lists use `new-password` only to keep the suggestions of the browser away.
  if (element.getAttribute("role") === "combobox") return false;
  return (
    isCodeBox(element) ||
    /(?:^|\s)(?:(?:current|new)-password|one-time-code|cc-\S+)(?:\s|$)/i.test(
      element.getAttribute("autocomplete") ?? "",
    ) ||
    [
      element.name,
      element.id,
      element.ariaLabel ?? "",
      element.placeholder,
      ...[...(element.labels ?? [])].map((label) => label.textContent),
    ].some((name) => isSecretName(name, element.type))
  );
}

/** One box for each digit of a code. A single short box is something else, such as an initial. */
function isCodeBox(field: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (field.maxLength !== 1) return false;
  const place = field.form ?? (field.getRootNode() as Document | ShadowRoot);
  return place.querySelectorAll('input[maxlength="1"]').length >= 4;
}

/** Reads `otpCode`, `otp-code` and `otp_code` alike. */
export function isSecretName(name: string, type = "text"): boolean {
  const parts = name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z\d]+/g, " ")
    .trim();
  if (
    /(?:^| )(?:otp|totp|pin|cvv2?|cvc2?|csc|passcode|passphrase|pwd|passwd)(?: |$|\d)/.test(parts)
  )
    return true;
  if (
    /(?:^| )(?:verification|security|auth|sms|2fa|mfa|one time|card) ?(?:code|number)/.test(parts)
  )
    return true;
  // The page for a forgotten password asks for an address there.
  return /password/.test(parts) && type !== "email" && !/e ?mail|user ?name|hint/.test(parts);
}

/** Controls where the place of the mouse, or the number of key presses, tells what someone chose. */
const CHOICES =
  "select,input[type=range],input[type=radio],input[type=number],input[type=date],input[type=time],input[type=datetime-local],input[type=month],input[type=week],input[type=color],input[list],[role=combobox],[role=listbox],[role=option],[role=slider],[role=spinbutton],[role=radio],[aria-haspopup=listbox]";
export const hidesChoice = (element: Element) => element.matches(CHOICES);
/** The browser's own controls, which send an event for each choice. */
export const reportsChoice = (element: Element) =>
  element.matches(
    "select,input:is([type=range],[type=radio],[type=number],[type=date],[type=time],[type=datetime-local],[type=month],[type=week],[type=color])",
  );
/** A text field with suggestions or a calendar, where arrows can move the choice and not the cursor. */
const HAS_POPUP =
  "[aria-autocomplete=list],[aria-autocomplete=both],[aria-activedescendant],[aria-expanded],[aria-controls],[aria-owns],[aria-haspopup]:not([aria-haspopup=false])";
/**
 * Whether this key can only move the cursor in a text field. In a field of one line, up and down
 * have no line to go to, so there they pick a suggestion or change a number, also without a role.
 */
export const movesCursor = (element: Element, key: string) =>
  !hidesChoice(element) &&
  !element.matches(HAS_POPUP) &&
  (/^(?:Arrow(?:Left|Right)|Home|End)$/.test(key) ||
    (/^(?:Arrow|Page)(?:Up|Down)$/.test(key) && !(element instanceof HTMLInputElement)));

/** Whether a report may say that this field was left empty. See docs/decisions/. */
export const maySayEmpty = (element: Element) =>
  !hidesChoice(element) && !element.matches(HAS_POPUP) && !isSecretField(element);
/** A space or a line break is text too, and so is a picture in an editor. */
export function isEmpty(element: Element): boolean {
  const text = fieldValue(element);
  if (element.matches("input,textarea")) return text === "";
  // Editors hold an empty line open with signs that nobody sees.
  return (
    text.replace(/[\u200b\ufeff]/g, "").replace(/\n$/, "") === "" &&
    !element.querySelector("img,picture,video,audio,canvas,svg,table,hr,iframe,input,button")
  );
}

/**
 * Whether the place of the mouse says what someone chose. Many sliders and clocks are a
 * plain bar or face, and the element with the role is beside or inside it.
 */
export function placeTells(element: Element): boolean {
  // On a drawing, the place is all that a report can say.
  if (element instanceof HTMLCanvasElement) return false;
  let around: Element | null = element;
  for (let up = 0; around && up < (isUsable(element) ? 1 : 4); up++) {
    if (around.matches("body,main,section,article,aside,form")) return false;
    if (around.matches(PLACES) || around.querySelector(PLACES)) return true;
    around = around.parentElement;
  }
  return false;
}
const PLACES = "input[type=range],[role=slider],[role=listbox],.ui-slider";

/** The dropdown that an option of the page's own making belongs to. */
export function dropdownOf(option: Element): Element {
  const root = option.getRootNode() as Document | ShadowRoot;
  const list = option.closest("[role=listbox]");
  const id = list?.id && CSS.escape(list.id);
  const opener = id && root.querySelector(`[aria-controls~="${id}"],[aria-owns~="${id}"]`);
  return opener || list || option;
}

/** The field that says that it opened this calendar. */
export function fieldBehind(calendar: Element): Element | undefined {
  const root = calendar.getRootNode() as Document | ShadowRoot;
  for (let each: Element | null = calendar; each; each = each.parentElement) {
    const id = each.id && CSS.escape(each.id);
    const field =
      id &&
      root.querySelector(
        ["aria-controls", "aria-owns"]
          .flatMap((name) =>
            ["input", "[role=combobox]"].map((what) => `${what}[${name}~="${id}"]`),
          )
          .join(","),
      );
    if (field && !each.contains(field)) return field;
  }
  return undefined;
}

/** The option that Enter would pick now. */
export function activeOption(element: Element): Element | undefined {
  if (element.matches("[role=option]")) return element;
  const id = element.getAttribute("aria-activedescendant");
  const active = id && (element.getRootNode() as Document | ShadowRoot).getElementById(id);
  return active && active.matches("[role=option]") ? active : undefined;
}

const FIELDS =
  "input,textarea,select,[contenteditable],[role=textbox],[role=searchbox],[role=combobox],[role=spinbutton],[role=option][aria-selected=true],[aria-haspopup=listbox]";
/** The name of a cell or a label also says what is in the fields inside it. This finds those values. */
export function valuesIn(element: Element): string[] {
  const root = element.getRootNode() as Document | ShadowRoot;
  // The name can come from other places, and those can be fields themselves.
  const ids = [element, ...element.querySelectorAll("[aria-labelledby]")].flatMap((each) =>
    (each.getAttribute("aria-labelledby") ?? "").split(/\s+/),
  );
  const named = [...new Set(ids)].flatMap((id) => (id && root.getElementById(id)) || []);
  const labels = "labels" in element ? [...((element.labels as NodeList | null) ?? [])] : [];
  const fields = new Set<Element>(named.filter((each) => each.matches(FIELDS)));
  for (const place of [element, ...named, ...labels] as Element[]) {
    for (const field of place.querySelectorAll(FIELDS)) fields.add(field);
  }
  // A box made of ordinary elements shows its value as its text.
  if (element.matches(FIELDS) && !element.matches("input,textarea,select")) fields.add(element);
  const values: string[] = [];
  for (const field of [...fields].slice(0, 500)) {
    if (field instanceof HTMLSelectElement) {
      values.push(...[...field.selectedOptions].map((option) => option.text));
    } else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      if (isEditable(field)) values.push(field.value);
    } else {
      values.push(field.textContent ?? "");
      // Two lines of a text have a space between them in a name.
      if (field instanceof HTMLElement) values.push(field.innerText);
      // A name leaves some parts out, such as an arrow that screen readers skip.
      const texts = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
      for (let count = 0; count < 100 && texts.nextNode(); count++)
        values.push(texts.currentNode.nodeValue ?? "");
    }
  }
  return values.map(words).filter(Boolean);
}

const words = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

/** What someone chose, in words. It never goes into a step by itself. */
export const optionText = (options: Iterable<Element>) =>
  [...options]
    .map((option) => (option instanceof HTMLOptionElement ? option.label : nameOf(option)))
    .join(", ");
function nameOf(element: Element): string {
  const name = words(computeAccessibleName(element));
  if (name || isEditable(element) || element instanceof HTMLSelectElement) return name;
  if (element instanceof HTMLInputElement || element.matches("[role=listbox]")) return "";
  // Something that is not a control, such as a bar that lies over a button. The
  // text of a large area says nothing, and may hold what someone typed.
  if (element.querySelector("textarea,select,[contenteditable]")) return "";
  const text = words(element.textContent);
  return text.length <= 200 ? text.slice(0, 80) : "";
}

const TAGS: Record<string, string> = {
  button: "button,input,summary",
  checkbox: "input",
  combobox: "select,input",
  link: "a[href]",
  listbox: "select",
  option: "option",
  radio: "input",
  searchbox: "input",
  slider: "input",
  spinbutton: "input",
  textbox: "input,textarea,[contenteditable]",
};

/** Long lists would make the page wait. Then the report leaves the number out. */
const MOST_MILLISECONDS = 20;

/** Which of several equal elements it is, such as the second "Details" in a list. */
function placeOf(
  element: Element,
  role: string,
  name: string,
): { nth: number; of: number } | undefined {
  const end = performance.now() + MOST_MILLISECONDS;
  const root = element.getRootNode() as Document | ShadowRoot;
  const selector = [`[role="${CSS.escape(role)}"]`, TAGS[role]].filter(Boolean).join(",");
  const field = element instanceof HTMLInputElement || isEditable(element);
  const text = field ? "" : words(element.textContent);
  const label = element.getAttribute("aria-label");
  let of = 0;
  let nth = 0;
  for (const other of root.querySelectorAll(selector)) {
    if (performance.now() > end) return undefined;
    if (other !== element) {
      // Cheap questions first, because asking for a name is slow.
      if (!field && words(other.textContent) !== text) continue;
      if (other.getAttribute("aria-label") !== label) continue;
      if (roleOf(other) !== role || !other.checkVisibility()) continue;
      if (nameOf(other) !== name) continue;
    }
    of += 1;
    if (other === element) nth = of;
  }
  return nth ? { nth, of } : undefined;
}

export function describeElement(element: Element): Found {
  const role = roleOf(element);
  // What someone chose stays private, and its place in the list says the same.
  if (element.closest("[role=option]") || role === "option") return role ? { role } : {};
  const name = nameOf(element);
  return {
    ...(role && { role }),
    ...(name && { name }),
    ...(role && placeOf(element, role, name)),
  };
}
