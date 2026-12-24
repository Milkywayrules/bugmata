import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import {
  clientOf,
  codeFor,
  expectAccessible,
  newFixer,
  newReport,
  signIn,
  projectOf,
  keepWatching,
  test,
} from "./person.ts";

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

test("when the mail fails, a code that came before still works", async ({ page }) => {
  const email = `${crypto.randomUUID()}@example.test`;
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByLabel("Code")).toBeVisible();
  const code = await codeFor(email);
  await page.getByRole("button", { name: "Use another email or ask for a new code" }).click();

  const sending = "**/api/auth/email-otp/send-verification-otp";
  await page.route(sending, (route) => route.fulfill({ status: 503, json: {} }));
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be sent");
  await expectAccessible(page);
  await page.getByRole("button", { name: "I already have a code" }).click();
  await page.getByLabel("Code").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("No reports yet")).toBeVisible();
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
  await page.getByRole("link", { name: "Compare before and after" }).click();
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
  await page.getByRole("link", { name: "Look at attempt 2" }).click();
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
  await page.goto(`/reports/${report.id}/check`);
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
  // A request that was still open can end the session first, and then the button is gone.
  await page
    .getByRole("button", { name: "Fix it myself" })
    .click({ timeout: 5000 })
    .catch(() => {});
  await expect(page).toHaveURL(/\/sign-in\?next=/);
});

test("signing out reaches other tabs, and says so when it fails", async ({ page, context }) => {
  await page.goto("/");
  await signIn(page);
  const other = await context.newPage();
  await keepWatching(other);
  await other.goto("/");
  await expect(other.getByRole("navigation", { name: "Projects" })).toBeVisible();

  const leave = async (name: string | RegExp = /@example.test/) => {
    await page.getByRole("button", { name }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
  };
  await page.getByRole("button", { name: /@example.test/ }).click();
  await page.getByRole("menuitem", { name: "Your name" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Ana");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("[data-slot=toast]")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Not saved yet");
  // The page is longer than the window, and the message must not scroll away.
  await page.setViewportSize({ width: 390, height: 260 });
  const answers: (() => void)[] = [];
  await page.route("**/api/auth/sign-out", (route) => {
    answers.push(() => void route.fulfill({ status: 500 }));
  });
  await leave("Ana");
  await expect(page.getByText("Signing out…")).toBeVisible();
  await expect(page.locator("[data-slot=toast]")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Projects" })).toBeHidden();
  answers[0]!();
  await expect(page.getByRole("alert")).toContainText("You may still be signed in");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Not saved yet");
  await page.unroute("**/api/auth/sign-out");
  await leave("Ana");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(other).toHaveURL(/\/sign-in/);

  // The old page goes away, also when the server says nothing more.
  await signIn(page);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Projects" })).toBeVisible();
  await page.route(/\/api\/v1\/me$|\/assets\/sign-in/, () => {});
  await leave();
  await expect(page.getByRole("navigation", { name: "Projects" })).toBeHidden();
  // Loading the whole page again would show nothing here, and later take away what was typed.
  await expect(page.getByText("You are signed out.")).toBeVisible();
});

test("a new person plays with the sample, and nothing reaches the server", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByText("No reports yet")).toBeVisible();
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/") && !request.url().endsWith("/me"))
      calls.push(request.url());
  });
  await page.getByRole("link", { name: "Open the sample" }).click();
  await expect(page).toHaveTitle("Sample report · usetarsee");
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expectAccessible(page);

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
  await expect(help).toBeFocused();

  // Both pages can hold the tour, so an open one must not go along.
  const { report } = await newReport(page);
  await page.goto(`/reports/${report.id}`);
  await help.click();
  await page.getByRole("menuitem", { name: "Open the sample" }).click();
  await expect(page).toHaveURL(/\/sample$/);
  await start();
  await expect(tour).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/reports\//);
  await expect(page.locator("#report-status")).toBeVisible();
  await expect(tour).toBeHidden();

  await page.goto("/reports/rep_unknown");
  await expect(page.getByRole("heading", { name: "There is nothing here" })).toBeVisible();
  await start();
  await expect(page).toHaveURL(/\/sample$/);
  await expect(tour).toBeVisible();

  await page.goto(`/reports/${report.id}`);
  await expect(page.locator("#report-status")).toBeVisible();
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

test("a person is offered the tour once, on any device", async ({ page, browser }) => {
  const email = `${crypto.randomUUID()}@example.test`;
  await page.goto("/");
  await signIn(page, email);
  const { report } = await newReport(page);
  const address = `/reports/${report.id}`;
  await page.goto(address);
  const offer = page.getByRole("region", { name: "New to reports?" });
  await offer.getByRole("button", { name: "Show me around" }).click();
  const tours = async () => (await api.getMe({ client: clientOf(page) })).tours;
  await expect(page.getByRole("button", { name: "Next" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog")).toContainText("2 of 4");
  await page.keyboard.press("Escape");
  await expect(offer).toBeHidden();
  await expect(page.getByRole("button", { name: "Help" })).toBeFocused();
  await expect
    .poll(tours)
    .toMatchObject([{ id: "report", outcome: "skipped", last_step: "events" }]);

  const other = await (await browser.newContext()).newPage();
  await keepWatching(other);
  await other.goto(address);
  await signIn(other, email);
  await expect(other.locator("#report-status")).toBeVisible();
  await expect(other.getByRole("region", { name: "New to reports?" })).toBeHidden();
  await other.context().close();

  // Someone who knows an older version gets a hint on Help, and nothing opens.
  await page.route("**/api/v1/me", async (route) => {
    const response = await route.fetch();
    const me = (await response.json()) as api.Me;
    await route.fulfill({ response, json: { ...me, tours: [{ ...me.tours[0]!, version: 0 }] } });
  });
  await page.reload();
  await page.getByRole("button", { name: "Help (something is new)" }).click();
  await expect(page.getByRole("menuitem", { name: "Show me around New" })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(offer).toBeHidden();
  await expectAccessible(page);
});

test("leaving the page in the middle of the tour counts as an answer", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("link", { name: "Open the sample" }).click();
  await page.getByRole("button", { name: "Show me around" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("link", { name: "Open the sample" }).click();
  await expect(page.locator("#report-status")).toBeVisible();
  await expect(page.getByRole("region", { name: "New to reports?" })).toBeHidden();
  const { tours } = await api.getMe({ client: clientOf(page) });
  expect(tours).toMatchObject([{ id: "report", outcome: "skipped" }]);
});

test("a new person sees the first steps until the first bug is in", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const list = page.getByRole("region", { name: "Send your first bug" });
  const step = (title: string) => list.getByRole("listitem").filter({ hasText: title });
  await expect(step("Create your account")).toContainText("Done");
  await expect(step("Add the browser extension")).not.toContainText("Done");
  await list.getByRole("button", { name: "Show the command" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "usetarsee sign-in --server http://localhost",
  );
  await expectAccessible(page);

  // The ticks come while the person is somewhere else, and take nothing away.
  const comeBack = () => page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  for (const token of [
    { name: "AI", scopes: ["reports:work" as const] },
    { name: "Chrome extension", scopes: ["reports:create" as const] },
  ]) {
    await api.createToken(projectOf(page), token, { client: clientOf(page) });
  }
  await expect(async () => {
    await comeBack();
    // Not by role, because an open dialog hides the page behind it from readers.
    const ai = page.locator("li", { hasText: "Connect your AI" });
    await expect(ai).toContainText("Done", { timeout: 500 });
  }).toPass();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list.getByRole("button", { name: "Show the command" })).toBeFocused();

  const tokens = "**/tokens";
  await page.route(tokens, (route) => route.fulfill({ status: 503 }));
  await page.reload();
  await expect(page.getByText("No reports yet")).toBeVisible();
  await expect(list).toBeHidden();
  await page.unroute(tokens);
  await page.reload();
  await expect(step("Add the browser extension")).toContainText("Done");
  await expect(step("Record a bug")).not.toContainText("Done");

  await newReport(page);
  await page.reload();
  await expect(page.getByRole("region", { name: "Your first bug is in" })).toBeVisible();
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByRole("link", { name: "Total is wrong" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide this list" })).toBeHidden();
});

test("a person who hides the first steps never sees them again", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const hide = page.getByRole("button", { name: "Hide this list" });
  const saved = page.waitForResponse("**/me/tours/first-steps");
  await hide.click();
  await expect(hide).toBeHidden();
  await expect(page.locator("#main")).toBeFocused();
  await saved;
  await page.reload();
  await expect(page.getByText("No reports yet")).toBeVisible();
  await expect(hide).toBeHidden();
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
  await expect(events.last()).toBeInViewport();
  await page.locator("[data-tour=timeline] input").focus();
  await page.keyboard.press("Home");
  // The page itself may have moved for the timeline. Only the list is asked here.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(events.first()).toBeInViewport();
  await expectAccessible(page);
});

test("the video, the timeline and the events stay in step", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  // 20 seconds of grey, that start 6 seconds into the capture.
  const bytes = await readFile(new URL("blank.webm", import.meta.url));
  const video = { kind: "video", media_type: "video/webm", bytes: bytes.length, surface: "tab" };
  const step = { action: "click", role: "button" };
  const { report, uploads } = await newReport(page, "With a video", {
    duration_ms: 30_000,
    not_captured: [],
    steps: [1000, 12_000, 28_000].map((t_ms) => ({ ...step, t_ms, name: `At ${t_ms}` })),
    network: [],
    logs: [],
    assets: [
      { ...video, started_ms: 6000, duration_ms: 20_000, microphone: false, page_sound: false },
    ],
  });
  const upload = uploads[0]!;
  await fetch(upload.url, { method: upload.method, headers: upload.headers, body: bytes });
  await api.completeAsset(upload.asset_id, { client: clientOf(page) });

  // The first link is too old, so the page has to ask for a second one.
  let links = 0;
  await page.route("**/link", async (route) => {
    const response = await route.fetch();
    const link = (await response.json()) as Awaited<ReturnType<typeof api.getAssetLink>>;
    links += 1;
    if (links === 1) link.expires_at = new Date(0).toISOString();
    else link.url += `#${links}`;
    await route.fulfill({ response, json: link });
  });
  const held = Promise.withResolvers<void>();
  await page.route(`${new URL(upload.url).origin}/**`, async (route) => {
    await held.promise;
    await route.continue();
  });

  await page.goto(`/reports/${report.id}`);
  const player = page.locator("video");
  const slider = page.locator("[data-tour=timeline] input");
  const seconds = () => player.evaluate((element: HTMLVideoElement) => element.currentTime);
  const choose = (at: number) => page.getByRole("button", { name: `"At ${at}"` }).click();
  const expectAt = async (atMs: number, videoAt: number) => {
    await expect.poll(seconds).toBeCloseTo(videoAt, 1);
    // Long enough for the player to answer with its own position.
    await page.waitForTimeout(300);
    await expect(slider).toHaveValue(String(atMs));
    await expect(page.locator("[aria-current=true]")).toContainText(`At ${atMs}`);
  };
  await expect(player).toBeVisible();
  await choose(12_000);
  held.resolve();
  await expectAt(12_000, 6);

  await player.dispatchEvent("error");
  await expect.poll(() => links).toBe(2);
  await expectAt(12_000, 6);
  await choose(1000);
  await expectAt(1000, 0);
  await choose(28_000);
  await expectAt(28_000, 20);

  await player.evaluate((element: HTMLVideoElement) => (element.currentTime = 6.5));
  await expect(slider).toHaveValue("12500");
});

test("a refusal says why, and the focus stays on the page", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { act, fix } = await newFixer(page, report.id);
  const status = page.locator("#report-status");
  await page.goto(`/reports/${report.id}`);
  const accept = page.getByRole("button", { name: "Fix it myself" });
  await expect(accept).toBeVisible();
  await fix("Someone was faster");
  await accept.press("Enter");
  await expect(page.locator("[data-slot=toast]")).toContainText("That did not work");
  await expect(page.getByRole("alert")).toContainText("not possible now");
  await expect(accept).toBeHidden();
  await expect(status).toBeFocused();

  await page.getByRole("link", { name: "Compare before and after" }).press("Enter");
  await page.getByRole("button", { name: "Still broken" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Still broken: attempt 1" });
  await dialog.getByLabel("What did you see?").fill("Same total");
  const answer = { action: "still_broken", attempt: 1, note: "No" } as const;
  await api.actOnReport(report.id, answer, { client: clientOf(page) });
  await act({ action: "accept" });
  const submit = dialog.getByRole("button", { name: "Still broken" });
  await submit.press("Enter");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(submit).toBeFocused();
  await expect(status).toContainText("Being fixed");
  await page.keyboard.press("Escape");
  await expect(status).toBeFocused();
});

test("a sign-in that is on its way can't be left behind", async ({ page }) => {
  await page.goto("/sign-in");
  const email = `${crypto.randomUUID()}@example.test`;
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByLabel("Code")).toBeFocused();
  await page.getByLabel("Code").fill(await codeFor(email));
  await page.route("**/api/auth/sign-in/**", () => {});
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Use another email" })).toBeDisabled();
});
