import { expect, type Page, test } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import { clientOf, expectAccessible, signIn } from "./person.ts";

const projectOf = (page: Page) => /projects\/([^/?]+)/.exec(page.url())![1]!;

async function newReport(page: Page, title = "Total is wrong", more: object = {}) {
  return api.createReport(
    projectOf(page),
    {
      title,
      expected: "The total is zero",
      actual: "The discount stays",
      capture: { ...sampleCapture, ...more, client_id: crypto.randomUUID() } as api.Capture,
    },
    { client: clientOf(page) },
  );
}

/** An AI with a token, that hands over a fix. */
async function newFixer(page: Page, reportId: string) {
  const { secret } = await api.createToken(
    projectOf(page),
    { name: "AI", scopes: ["reports:read", "reports:work"] },
    { client: clientOf(page) },
  );
  const client = clientOf(page, secret);
  const none = { kind: "none" as const, reason: "Not possible in this test" };
  const act = (action: api.Action) => api.actOnReport(reportId, action, { client });
  const fix = async (note: string) => {
    await act({ action: "accept" });
    const handover = { commit: "abc1234", note, before: none, after: none };
    await act({ action: "hand_over", handover });
  };
  return { act, fix };
}

test("a new person signs in, sees an empty project and signs out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
  await expectAccessible(page);
  await signIn(page);
  await expect(page.getByText("No reports yet")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: /@example.test/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("a wrong code says so and lets the person try again", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${crypto.randomUUID()}@example.test`);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("wrong or too old");
  await expect(page.getByLabel("Code")).toHaveAttribute("aria-invalid", "true");
});

test("sign-in goes back to the page that was asked for, but never to another site", async ({
  page,
}) => {
  await page.goto("/reports/rep_unknown");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "There is nothing here" })).toBeVisible();

  for (const next of [
    "//evil.example",
    "https://evil.example",
    "/\\evil.example",
    "/x/..//evil.example",
  ]) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(/localhost:\d+\/projects\//);
  }
});

test("QA rejects a fix, then confirms the next one", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { fix } = await newFixer(page, report.id);

  await page.reload();
  await page.getByRole("link", { name: "Total is wrong" }).click();
  await expect(page.getByText("TypeError: discount is undefined")).toBeVisible();
  await expectAccessible(page);

  await fix("First try");
  await page.reload();
  await page.getByRole("button", { name: "Still broken" }).click();
  await page.getByLabel("What did you see?").fill("Same total");
  await expectAccessible(page);
  const dialog = page.getByRole("dialog", { name: "Still broken: attempt 1" });
  await dialog.getByRole("button", { name: "Still broken" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("The report is open again. Nobody is assigned")).toBeVisible();
  await expect(page.locator("#report-status")).toBeFocused();
  await expect(page.getByText("Same total")).toBeVisible();

  await fix("Second try");
  await page.reload();
  await page.getByRole("button", { name: "It's fixed" }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(page.locator("#report-status")).toBeFocused();
});

test("text from a page or a person is never run", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const attack = `<img src=x onerror="document.title='hacked'">`;
  const { report } = await newReport(page, attack);
  await page.goto(`/reports/${report.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(attack);
  await expect(page).toHaveTitle("Report #1 · usetarsee");
});

test("a verdict never lands on an attempt that QA did not see", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { fix } = await newFixer(page, report.id);
  await fix("First try");
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Still broken" }).click();
  const dialog = page.getByRole("dialog", { name: "Still broken: attempt 1" });
  await dialog.getByLabel("What did you see?").fill("About the first try");

  const client = clientOf(page);
  const answer = { action: "still_broken", attempt: 1, note: "No" } as const;
  await api.actOnReport(report.id, answer, { client });
  await fix("Second try");
  for (let i = 0; i < 2; i++) {
    await dialog.getByRole("button", { name: "Still broken" }).click();
    await expect(dialog.getByRole("alert")).toContainText("attempt 2");
  }
  const now = await api.getReport(report.id, undefined, { client });
  expect(now.untrusted.attempts[1]!.verdict).toBeNull();
});

test("QA sees why a fixer wants to close, and closes with that reason", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { act } = await newFixer(page, report.id);
  await act({ action: "accept" });
  await act({ action: "hand_back", reason: "Too rare", propose_close: "wont_fix" });
  await page.goto(`/reports/${report.id}`);
  await expect(page.getByText("Won't fix: Too rare")).toBeVisible();
  await page.getByRole("button", { name: "Close report" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Reason")).toHaveValue("wont_fix");
  await dialog.getByLabel("Why is there nothing to fix?").fill("Agreed");
  await dialog.getByRole("button", { name: "Close report" }).click();
  await expect(page.getByRole("button", { name: "Open it again" })).toBeVisible();
});

test("a page that failed loads again, and an ended session asks for a code", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const address = `**/api/v1/reports/${report.id}`;
  await page.route(address, (route) =>
    route.fulfill({ status: 400, json: { error: { code: "internal", message: "Broken" } } }),
  );
  await page.goto(`/reports/${report.id}`);
  await expect(page.getByRole("alert")).toContainText("Broken");
  await page.unroute(address);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Total is wrong");

  await page.context().clearCookies();
  await page.getByRole("button", { name: "Fix it myself" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("signing out reaches other tabs, and says so when it fails", async ({ page, context }) => {
  await page.goto("/");
  await signIn(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("navigation", { name: "Projects" })).toBeVisible();

  const leave = async () => {
    await page.getByRole("button", { name: /@example.test/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
  };
  await page.route("**/api/auth/sign-out", (route) => route.fulfill({ status: 500 }));
  await leave();
  await expect(page.getByRole("alert")).toContainText("You are still signed in");
  await page.unroute("**/api/auth/sign-out");
  await leave();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(other).toHaveURL(/\/sign-in/);
});

test("a new person plays with the sample, and nothing reaches the server", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("link", { name: "Open the sample" }).click();
  await expect(page).toHaveTitle("Sample report · usetarsee");
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectAccessible(page);

  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/") && !request.url().endsWith("/me"))
      calls.push(request.url());
  });
  await page.getByRole("button", { name: "Fix it myself" }).click();
  await expect(page.locator("#report-status")).toBeFocused();
  await page.getByRole("button", { name: "It's fixed" }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("button", { name: "Fix it myself" })).toBeVisible();
  expect(calls).toEqual([]);

  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Help" })).toBeFocused();
  await page.getByRole("link", { name: "usetarsee" }).click();
  await page.getByRole("link", { name: "Open the sample" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Not now" })).toBeHidden();
});

test("Help starts the tour from any page, and Back leaves it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const help = page.getByRole("button", { name: "Help" });
  const start = async () => {
    await help.click();
    await page.getByRole("menuitem", { name: "Show me around" }).click();
  };
  await start();
  await expect(page).toHaveURL(/\/sample$/);
  const tour = page.getByRole("dialog");
  await expect(tour).toBeVisible();
  await expectAccessible(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(tour).toBeHidden();

  const { report } = await newReport(page);
  await page.goto(`/reports/${report.id}`);
  await start();
  for (let step = 1; step < 4; step++) {
    await expect(tour).toContainText(`${step} of 4`);
    await page.keyboard.press("ArrowRight");
  }
  await expect(tour).toContainText("4 of 4");
  await page.keyboard.press("Escape");
  await expect(tour).toBeHidden();
  await expect(help).toBeFocused();
});

test("the timeline and the events show one moment, also past the first page", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const step = sampleCapture.steps[0]!;
  const steps = Array.from({ length: 130 }, (_, at) => ({ ...step, t_ms: at * 10 }));
  const { report } = await newReport(page, "Many steps", { steps });
  await page.goto(`/reports/${report.id}`);
  const events = page.locator("[data-tour=events]").getByRole("button");
  const others = sampleCapture.logs.length + sampleCapture.network.length;
  await expect(events).toHaveCount(130 + others);
  await events.last().click();
  await expect(events.last()).toHaveAttribute("aria-current", "true");
  await expect(events.first()).not.toHaveAttribute("aria-current", "true");
  await expectAccessible(page);
});
