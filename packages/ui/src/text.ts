import type { ActionName, Block, CloseReason, ReportStatus } from "@bugmata/contract";

/*
 * The words that the web app and the extension share. Keep them here, so that one
 * thing has one name everywhere. An action keeps its name from the button to the
 * message that follows it. The product is "bugmata", always in lowercase.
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
  cannot_check: "Can't check it",
  close: "Close report",
  decline_close: "Keep it open",
  reopen: "Reopen it",
};

/** What the page says after an action worked. */
export const doneText: Record<ActionName, string> = {
  assign: "Assigned",
  allow_attempt: "One more attempt is allowed",
  accept: "You're fixing this one",
  hand_back: "OK, you're off this one",
  hand_over: "Handed over. QA takes it from here",
  confirm: "Fix confirmed",
  still_broken: "It's open again, with nobody assigned",
  cannot_check: "It's open again. This one doesn't count as a failed attempt",
  close: "Report closed",
  decline_close: "OK, it stays open",
  reopen: "It's open again",
};

export const closeReasonText: Record<CloseReason, string> = {
  not_a_bug: "Not a bug",
  duplicate: "Duplicate",
  wont_fix: "Won't fix",
};

export const blockText: Record<Block, { title: string; text: string }> = {
  close_proposed: {
    title: "QA has to decide if this gets closed",
    text: "The fixer asked to close it. Nobody can take it until QA closes it or keeps it open.",
  },
  attempt_limit: {
    title: "Three fixes, still broken",
    text: "From here on, someone has to allow each new attempt. Maybe talk to the reporter before that.",
  },
};

export const fixText = {
  title: "Who's fixing this?",
  ai: "Hand to AI",
  aiTitle: "Run this where your AI works",
  previousFixer: (name: string) => `${name} had it last, but anyone can take it.`,
};

export const confirmText = {
  title: "Is it fixed?",
  nothingYet: "Not yet. Once there's a fix, you can compare before and after here.",
  original: "Your report",
  before: "Before the fix",
  after: "After the fix",
  filesOnly: "These files came from the fixer. We haven't checked or cleaned them.",
  test: "A test for this bug",
  testNotChecked:
    "The fixer ran this test, we didn't. It could be about a different bug, so compare it with your report.",
  noEvidence: "No recording. The fixer says why:",
  stillBrokenNote: "What did you see?",
  cannotCheckNote: "Why can't you check it?",
  noteMissing: "Write one line, so the next person knows what to do.",
  recordAgain: "Record it again",
  recordAgainHelp: "Optional. The new recording goes next to the first one and never replaces it.",
  otherBug:
    "Something else broke? That's a new bug. Confirm this fix, then start a new report that links to it.",
};

export const captureText = {
  record: "Record",
  screenshot: "Screenshot",
  screenshotHelp: "Already happened? A screenshot works too.",
  video: "Add video",
  voice: "Add my voice",
  title: "Title",
  expected: "What did you expect?",
  actual: "What happened?",
  required: "This can't be empty. One line is enough.",
  names: "Names on what you clicked",
  namesHelp:
    "We can't tell a person's name from a button label, so hide the ones that should stay private. What you picked in a dropdown stays hidden until you show it.",
  check:
    "We already hid the passwords and tokens we recognized. We can miss some, so look before you submit.",
  notSentYet: "Nothing leaves your browser until you press Submit.",
  submit: "Submit",
  submitted: "Report submitted",
  notRecorded: "Not recorded",
};

export const problemText = {
  offline: {
    title: "You're offline",
    text: "Your report is saved on this device and goes out when the connection is back.",
  },
  notSent: {
    title: "The report wasn't sent",
    text: "It's still on this device. Check your connection, then press Submit again.",
  },
  notLoaded: {
    title: "The report didn't load",
    text: "Nothing is lost. Try again in a moment.",
  },
  notFound: {
    title: "We can't find this report",
    text: "It was deleted, or you don't have access. Ask whoever sent you the link.",
  },
  someoneWasFaster: {
    title: "Someone just changed this report",
    text: "Take another look before you go on.",
  },
  fileGone: (since: string) => `This file has been gone since ${since}.`,
};

export const emptyText = {
  noReports: {
    title: "No reports yet",
    text: "Reports you send from the extension show up here. Want to see one first? Open the sample.",
    action: "Open the sample",
  },
  noMatches: {
    title: "Nothing matches",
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
      text: "It records the bug, in Chrome or Firefox. It'll ask you to connect it to this project.",
      noStore: "It's not in the browser stores yet, so you add it by hand and then connect it.",
      action: "Add the extension",
      guide: "Show me how",
    },
    report: {
      title: "Record a bug",
      text: "Press the bugmata button in your browser. Any page works.",
      practice: "No bug at hand? Our practice page has bugs on purpose.",
      action: "Open the practice page",
    },
    ai: {
      title: "Connect your AI",
      text: "You can skip this. Engineers can take and fix bugs without it.",
      action: "Show the command",
    },
  },
  command: {
    title: "Run this where your AI works",
    text: "You need the bugmata command line tool for this. Your browser opens and asks if it may read reports and work on them. It can never confirm a fix.",
    copy: "Copy",
    guide: "About the command line tool",
  },
} as const;

/** What the page of the extension says once this browser is connected. */
export const extensionWelcomeText = {
  pin: {
    title: "Pin bugmata to your toolbar",
    chrome: "Open the puzzle menu next to the address bar and press the pin next to bugmata.",
    firefox: "Open the puzzle menu, press the gear next to bugmata and choose Pin to Toolbar.",
    done: "Done, it's on your toolbar.",
  },
  record: {
    title: "Record a bug",
    text: "Go to the page with the bug and press the bugmata button.",
    practice: "No bug at hand? Our practice page has bugs on purpose.",
    action: "Open the practice page",
  },
  shortcuts: {
    title: "Keyboard shortcuts",
    open: "Open bugmata",
    record: "Start or stop recording",
    screenshot: "Take a screenshot",
    none: "Not set",
    /** Another extension can hold the same keys, and then Chrome gives us none. */
    missing: "Your browser didn't give us all of these shortcuts. You can pick your own keys.",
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
      { label: "Open bugmata", keys: ["Alt", "Shift", "U"] },
      { label: "Record", keys: ["Alt", "Shift", "K"] },
      { label: "Screenshot", keys: ["Alt", "Shift", "S"] },
    ],
  },
];

export const shortcutSettingText = {
  title: "Single-letter shortcuts",
  text: "Using voice control? Turn these off, or the words you say can trigger them.",
};
