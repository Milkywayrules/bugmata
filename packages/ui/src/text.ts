import type { ActionName, Block, CloseReason, ReportStatus } from "@usetarsee/contract";

/*
 * The words that the web app and the extension share. Keep them here, so that one
 * thing has one name everywhere. An action keeps its name from the button to the
 * message that follows it. The product is "usetarsee", always in lowercase.
 */

export const statusText: Record<ReportStatus | "in_cli", string> = {
  open: "Open",
  in_progress: "Being fixed",
  // A token cannot tell us whether a person or their AI does the work.
  in_cli: "Being fixed in the CLI",
  fix_ready: "Needs a check",
  confirmed: "Confirmed",
  closed: "Closed",
};

export const actionText: Record<ActionName, string> = {
  assign: "Assign a teammate",
  allow_attempt: "Allow another attempt",
  accept: "Fix it myself",
  hand_back: "Give it back",
  hand_over: "Hand over for checking",
  confirm: "It's fixed",
  still_broken: "Still broken",
  cannot_check: "Cannot check",
  close: "Close report",
  decline_close: "Keep it open",
  reopen: "Open it again",
};

/** What the page says after an action worked. */
export const doneText: Record<ActionName, string> = {
  assign: "Teammate assigned",
  allow_attempt: "Another attempt is allowed",
  accept: "You are fixing this report",
  hand_back: "The report is open again. Anyone can take it",
  hand_over: "Handed over. QA compares before and after next",
  confirm: "Fix confirmed",
  still_broken: "The report is open again. Nobody is assigned",
  cannot_check: "The report is open again. This does not count as a failed attempt",
  close: "Report closed",
  decline_close: "The report stays open",
  reopen: "The report is open again",
};

export const closeReasonText: Record<CloseReason, string> = {
  not_a_bug: "Not a bug",
  duplicate: "Duplicate",
  wont_fix: "Won't fix",
};

export const blockText: Record<Block, { title: string; text: string }> = {
  close_proposed: {
    title: "QA decides if this report closes",
    text: "The fixer proposes to close it. Nobody can take the report until QA closes it or keeps it open.",
  },
  attempt_limit: {
    title: "Three fixes did not work",
    text: "Someone has to allow each new attempt from here. It helps to talk to the reporter first.",
  },
};

export const fixText = {
  title: "Who fixes this?",
  ai: "Hand to AI",
  aiTitle: "Run this where your AI works",
  previousFixer: (name: string) => `${name} worked on it last. Anyone can take it.`,
};

export const confirmText = {
  title: "Is it fixed?",
  nothingYet: "Nothing to confirm yet. You compare before and after here once there is a fix.",
  original: "Your report",
  before: "Before the fix",
  after: "After the fix",
  filesOnly: "Files from the fixer. We have not checked or cleaned them.",
  test: "A test for this bug",
  testNotChecked:
    "The fixer ran this test, and we did not. It can also be about another bug, so compare it with your report.",
  noEvidence: "No recording. The fixer says why:",
  stillBrokenNote: "What did you see?",
  cannotCheckNote: "Why can't you check it?",
  noteMissing: "Write one line, so that the next person knows what to do.",
  recordAgain: "Record it again",
  recordAgainHelp: "Optional. A new recording sits next to the first one and never replaces it.",
  otherBug: "Something else broke? Confirm this fix, then start a new report that links to it.",
};

export const captureText = {
  record: "Record",
  screenshot: "Screenshot",
  screenshotHelp: "For a bug that already happened.",
  video: "Add video",
  voice: "Add my voice",
  title: "Title",
  expected: "What did you expect?",
  actual: "What happened?",
  required: "One line is enough, but it can't be empty.",
  names: "Names on what you clicked",
  namesHelp:
    "We can't tell a person's name from a button label. Hide the ones that should stay private. What was chosen in a dropdown is hidden until you show it.",
  check:
    "Passwords and tokens that we recognize are hidden already. We can miss some, so look before you submit.",
  notSentYet: "Nothing leaves your browser until you press Submit.",
  submit: "Submit",
  submitted: "Report submitted",
  notRecorded: "Not recorded",
};

export const problemText = {
  offline: {
    title: "You are offline",
    text: "What you submit is saved on this device, and goes out when the connection is back.",
  },
  notSent: {
    title: "The report was not sent",
    text: "It is still on this device. Check your connection, then press Submit again.",
  },
  notLoaded: {
    title: "The report did not load",
    text: "Nothing is lost. Try again in a moment.",
  },
  notFound: {
    title: "This report is not here",
    text: "It was deleted, or you don't have access. Ask the person who sent you the link.",
  },
  someoneWasFaster: {
    title: "This report has changed",
    text: "Someone else updated it while you were here. Look at it again before you go on.",
  },
  fileGone: (since: string) => `This file is gone since ${since}.`,
};

export const emptyText = {
  noReports: {
    title: "No reports yet",
    text: "Reports that you submit from the extension show up here. The sample shows what one looks like.",
    action: "Open the sample",
  },
  noMatches: {
    title: "No report matches",
    text: "Try fewer filters or other words.",
    action: "Clear filters",
  },
};

/** The first steps after signing up. The ids match what the app can check by itself. */
export const firstRunText = {
  title: "Send your first bug",
  doneTitle: "Your first bug is in",
  hide: "Hide this list",
  steps: {
    account: { title: "Create your account" },
    extension: {
      title: "Add the browser extension",
      text: "It records the bug. It works in Chrome and Firefox, and asks you to connect it to this project.",
      noStore: "It is not in the browser stores yet, so you add it by hand and then connect it.",
      action: "Add the extension",
      guide: "Show me how",
    },
    report: {
      title: "Record a bug",
      text: "Press the usetarsee button in your browser. Any page works.",
      practice: "Or use our practice page, which has bugs on purpose.",
      action: "Open the practice page",
    },
    ai: {
      title: "Connect your AI",
      text: "Engineers can take and fix bugs without it.",
      action: "Show the command",
    },
  },
  command: {
    title: "Run this where your AI works",
    text: "It needs the usetarsee command line tool. Your browser opens and asks if it may read reports and work on them. It can never confirm a fix.",
    copy: "Copy",
    guide: "About the command line tool",
  },
} as const;

/** What the page of the extension says once this browser is connected. */
export const extensionWelcomeText = {
  pin: {
    title: "Keep usetarsee in reach",
    chrome: "Open the puzzle menu next to the address bar and press the pin next to usetarsee.",
    firefox: "Open the puzzle menu, press the gear next to usetarsee and choose Pin to Toolbar.",
    done: "usetarsee is on your toolbar.",
  },
  record: {
    title: "Record a bug",
    text: "Go to the page with the bug and press the usetarsee button.",
    practice: "No bug at hand? Try our practice page, which has bugs on purpose.",
    action: "Open the practice page",
  },
  shortcuts: {
    title: "Keyboard shortcuts",
    open: "Open usetarsee",
    record: "Start or stop recording",
    screenshot: "Take a screenshot",
    none: "Not set",
    /** Another extension can hold the same keys, and then Chrome gives us none. */
    missing: "Your browser did not give us every shortcut. You can choose your own keys.",
    change: "Change shortcuts",
  },
};

/** `keys` are pressed together. `after` is pressed after them. */
export const shortcuts: {
  title: string;
  items: { label: string; keys: string[]; after?: string }[];
}[] = [
  {
    title: "Anywhere",
    items: [
      { label: "Search", keys: ["/"] },
      { label: "Go to reports", keys: ["G"], after: "R" },
      { label: "Show all shortcuts", keys: ["?"] },
    ],
  },
  {
    title: "In a report",
    items: [
      { label: "Play or pause", keys: ["Space"] },
      { label: "Previous event", keys: ["J"] },
      { label: "Next event", keys: ["L"] },
      { label: "Fix it myself", keys: ["T"] },
      { label: "Copy the command for AI", keys: ["C"] },
      { label: "Compare before and after", keys: ["V"] },
    ],
  },
  {
    title: "Extension",
    items: [
      { label: "Open usetarsee", keys: ["Alt", "Shift", "U"] },
      { label: "Record", keys: ["Alt", "Shift", "K"] },
      { label: "Screenshot", keys: ["Alt", "Shift", "S"] },
    ],
  },
];

export const shortcutSettingText = {
  title: "Single-letter shortcuts",
  text: "Turn these off if you use voice control, because spoken words can trigger them.",
};
