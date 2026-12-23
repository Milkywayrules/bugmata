import type { Step } from "@usetarsee/contract";

export type Action = Step["action"];

export type RequestEvidence = {
  method: "GET" | "POST" | "PUT";
  path: string;
  status: number;
  /** At least this many of them after QA presses Start on the open page. */
  times: number;
};

export type Bug = {
  id: string;
  page: string;
  /** What a QA person would type as the title. */
  title: string;
  steps: string[];
  expected: string;
  actual: string;
  /** What a good report has to hold, so that someone can find the cause. */
  evidence: {
    actions: Action[];
    requests?: RequestEvidence[];
    /** The error's name. Its message differs between browsers. */
    error?: "TypeError" | "SyntaxError";
    environment?: "timezone" | "viewport";
    /** An earlier request to this path ends after a later one. */
    overtaken?: string;
    /** The click was on one of several equal elements. */
    pressed?: { nth: number; of: number };
    /** The bug happens inside an embedded frame, where capture may see less. */
    insideFrame?: true;
  };
};

export const bugs: Bug[] = [
  {
    id: "stale-search",
    page: "/customers",
    title: "Search shows the wrong customers",
    steps: ["Open Customers", "Type sari in Search at normal speed", "Wait two seconds"],
    expected: "Only Sari Wulandari is listed.",
    actual: "Sari appears for a moment, then other customers come back.",
    evidence: {
      actions: ["type"],
      requests: [{ method: "GET", path: "/api/customers", status: 200, times: 4 }],
      overtaken: "/api/customers",
    },
  },
  {
    id: "apostrophe-name",
    page: "/customers",
    title: "Cannot add a customer with an apostrophe",
    steps: ["Open Customers", "Enter the name Nur'aini and any email", "Press Add customer"],
    expected: "The page says that the customer was added.",
    actual: "Nothing happens and no message appears.",
    evidence: {
      actions: ["type", "click"],
      requests: [{ method: "POST", path: "/api/customers", status: 500, times: 1 }],
    },
  },
  {
    id: "coupon-stays",
    page: "/cart",
    title: "Removed coupon still changes the total",
    steps: [
      "Open Cart",
      "Enter the coupon HEMAT10 and press Apply",
      "Press Remove coupon",
      "Press Go to checkout",
    ],
    expected: "Checkout shows the full price, Rp200,000.",
    actual: "The cart shows Rp200,000, but checkout still shows Rp180,000.",
    evidence: {
      actions: ["type", "click", "navigate"],
      requests: [{ method: "PUT", path: "/api/cart/coupon", status: 200, times: 1 }],
    },
  },
  {
    id: "order-without-coupon",
    page: "/checkout",
    title: "Place order does nothing",
    steps: ["Open Checkout without using a coupon", "Press Place order"],
    expected: "The page says that the order was placed.",
    actual: "The button does nothing.",
    evidence: { actions: ["click"], error: "TypeError" },
  },
  {
    id: "day-early",
    page: "/checkout",
    title: "Delivery date is one day early",
    steps: [
      "Use a computer set to Indonesian time",
      "Open Checkout",
      "Choose Tuesday 12 January 2027",
    ],
    expected: "The page says that the order arrives on 2027-01-12.",
    actual: "The page says 2027-01-11.",
    evidence: { actions: ["select"], environment: "timezone" },
  },
  {
    id: "wrong-order",
    page: "/orders",
    title: "Details opens a different order",
    steps: ["Open Orders", "Sort by Highest total", "Press Details in the second row"],
    expected: "The order from the second row opens, number 1009.",
    actual: "Order 1002 opens.",
    evidence: { actions: ["select", "click", "navigate"], pressed: { nth: 2, of: 5 } },
  },
  {
    id: "archives-too-many",
    page: "/orders",
    title: "Archive removes orders I did not select",
    steps: ["Open Orders", "Tick Select all on this page", "Press Archive selected"],
    expected: "The 5 orders on this page are archived.",
    actual: "All 12 orders are archived.",
    evidence: {
      actions: ["check", "click"],
      requests: [{ method: "POST", path: "/api/orders/archive", status: 200, times: 1 }],
    },
  },
  {
    id: "double-refund",
    page: "/orders?order=1003",
    title: "Customer was refunded twice",
    steps: ["Open order 1003", "Double-click Refund order"],
    expected: "The order is refunded once.",
    actual: "The page says that 2 refunds were sent.",
    evidence: {
      actions: ["click"],
      requests: [{ method: "POST", path: "/api/orders/refund", status: 200, times: 2 }],
    },
  },
  {
    id: "enter-loses-note",
    page: "/orders?order=1003",
    title: "Note disappears when I press Enter",
    steps: ["Open order 1003", "Type a note", "Press Enter"],
    expected: "The note is saved and shown under the field.",
    actual: "The page reloads as the order list, and the note is gone.",
    evidence: { actions: ["type", "key", "navigate"] },
  },
  {
    id: "drag-to-end",
    page: "/products",
    title: "Product disappears when I move it to the end",
    steps: ["Open Products", "Drag the first product below the last one"],
    expected: "The product becomes the last of four.",
    actual: "The product is gone and three are left.",
    evidence: {
      actions: ["drag"],
      requests: [{ method: "PUT", path: "/api/products/order", status: 200, times: 1 }],
    },
  },
  {
    id: "capital-file-name",
    page: "/products",
    title: "Photo from my camera is refused",
    steps: ["Open Products", "Choose a photo whose name ends in .JPG, in capitals"],
    expected: "The page says that the photo was added.",
    actual: "The page says that only JPG and PNG files are allowed.",
    evidence: {
      actions: ["upload"],
      requests: [{ method: "POST", path: "/api/products/photo", status: 415, times: 1 }],
    },
  },
  {
    id: "repeated-activity",
    page: "/activity",
    title: "Activity list repeats itself",
    steps: ["Open Activity", "Scroll to the end of the list, twice"],
    expected: "The last entry is number 60.",
    actual: "Entries 21 to 40 appear twice, and 41 to 60 never do.",
    evidence: {
      actions: ["scroll"],
      requests: [{ method: "GET", path: "/api/activity", status: 200, times: 2 }],
    },
  },
  {
    id: "endless-export",
    page: "/report",
    title: "Export never finishes",
    steps: ["Open Report", "Press Export"],
    expected: "The page says that 12 rows are ready.",
    actual: "The page says Preparing forever.",
    evidence: {
      actions: ["click"],
      requests: [{ method: "GET", path: "/api/report", status: 200, times: 1 }],
      error: "SyntaxError",
    },
  },
  {
    id: "covered-save",
    page: "/settings",
    title: "Save does not work on a small window",
    steps: [
      "Make the window narrower than 900 pixels",
      "Open Settings",
      "Change the shop name",
      "Press Save",
    ],
    expected: "The page says Saved.",
    actual: "Nothing is saved, because the help bar lies over the button.",
    evidence: { actions: ["type", "click"], environment: "viewport" },
  },
  {
    id: "capital-email",
    page: "/sign-in",
    title: "Cannot sign in on my phone",
    steps: [
      "Open Sign in",
      "Enter the email Tester@example.com, with a capital T, and the password from the page",
      "Press Sign in",
    ],
    expected: "The page says that you are signed in.",
    actual: "The page says that the email or password is wrong.",
    evidence: {
      actions: ["type", "click"],
      requests: [{ method: "POST", path: "/api/sign-in", status: 401, times: 1 }],
    },
  },
  {
    id: "valid-card-refused",
    page: "/pay",
    title: "Card is called expired but it is still valid",
    steps: ["Open Pay", "Enter the card number from the page and the expiry 01/27", "Press Pay"],
    expected: "The page says that the card was accepted.",
    actual: "The page says that the card has expired.",
    evidence: { actions: ["type", "click"], insideFrame: true },
  },
];

export const bugIds: ReadonlySet<string> = new Set(bugs.map((bug) => bug.id));

/** Reads "all", "none" or a comma-separated list of bug ids. */
export function parseFixed(value: string): Set<string> {
  if (value === "all") return new Set(bugIds);
  if (value === "none" || value === "") return new Set();
  const ids = value.split(",").map((id) => id.trim());
  for (const id of ids) {
    if (!bugIds.has(id)) throw new Error(`Unknown bug "${id}". Known: ${[...bugIds].join(", ")}`);
  }
  return new Set(ids);
}
