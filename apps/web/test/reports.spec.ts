import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import { clientOf, expectAccessible, newFixer, newReport, signIn } from "./person.ts";

const VIDEO = fileURLToPath(new URL("two-seconds.webm", import.meta.url));
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const picture = { name: "after.png", mimeType: "image/png", buffer: PIXEL };

/** Adds a capture with a real video, the way the extension does. */
async function addVideo(page: Page, reportId: string, role: "before" | "after" | "recheck") {
  const client = clientOf(page);
  const file = await readFile(VIDEO);
  const video = {
    kind: "video",
    media_type: "video/webm",
    bytes: file.length,
    started_ms: 0,
    duration_ms: 2000,
    surface: "tab",
    microphone: false,
    page_sound: false,
  } as const;
  const capture = {
    ...sampleCapture,
    logs: [],
    network: [],
    assets: [video],
    client_id: crypto.randomUUID(),
    captured_at: new Date().toISOString(),
  } as unknown as api.Capture;
  const added = await api.addCapture(reportId, { role, capture }, { client });
  const [upload] = added.uploads;
  const answer = await fetch(upload!.url, {
    method: "PUT",
    headers: upload!.headers,
    body: file,
  });
  expect(answer.status).toBe(200);
  await api.completeAsset(upload!.asset_id, { client });
  return added.capture.id;
}

test("an engineer takes a report, hands over files, and QA compares and confirms", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Fix it myself" }).click();
  await expect(page.getByRole("heading", { name: "You are fixing this report" })).toBeVisible();
  await page.getByRole("link", { name: "Hand over for checking" }).click();
  await expectAccessible(page);

  await page.getByLabel("What did you change?").fill("The discount is cleared too");
  const before = page.getByRole("group", { name: "Before the fix" });
  await before.getByLabel("I can't show it").check();
  await before.getByLabel("Why not?").fill("The old version is gone");
  const after = page.getByRole("group", { name: "After the fix" });
  await after.getByLabel("Files").setInputFiles(picture);
  const send = page.getByRole("button", { name: "Hand over for checking" });
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Add a place to try it");
  await page.getByLabel("Commit").fill("ABC1234");
  await send.click();

  await expect(page.getByText("Handed over. QA compares before and after next")).toBeVisible();
  await expect(page.locator("#report-status")).toBeFocused();
  await page.getByRole("link", { name: "Compare before and after" }).click();
  await expect(page).toHaveURL(/\/check\?attempt=1$/);
  await expect(page.getByText("“The old version is gone”")).toBeVisible();
  await expect(page.getByRole("img", { name: "After the fix: Screenshot" })).toBeVisible();
  await expect(page.getByText("We have not checked or cleaned them")).toBeVisible();
  await expect(page.getByText("1 failed request and 1 uncaught error")).toBeVisible();
  await expect(page.getByText("abc1234")).toBeVisible();
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);

  await page.getByRole("button", { name: "It's fixed" }).click();
  await expect(page.locator("#report-status")).toBeFocused();
  await expect(page.getByText("You said it is fixed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Still broken" })).toBeHidden();
});

test("a wrong file is refused before anything is sent, and the text stays", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  await api.actOnReport(report.id, { action: "accept" }, { client: clientOf(page) });
  await page.goto(`/reports/${report.id}/hand-over`);
  await page.getByLabel("What did you change?").fill("A fix");
  await page.getByLabel("Commit").fill("abc1234");
  const drawing = { name: "drawing.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") };
  await page
    .getByRole("group", { name: "Before the fix" })
    .getByLabel("Files")
    .setInputFiles(drawing);
  await page
    .getByRole("group", { name: "After the fix" })
    .getByLabel("Files")
    .setInputFiles(picture);
  await page.getByRole("button", { name: "Hand over for checking" }).click();
  await expect(page.getByRole("alert")).toContainText("“drawing.png” is not a PNG");
  await expect(page.getByLabel("What did you change?")).toHaveValue("A fix");
  const now = await api.getReport(report.id, undefined, { client: clientOf(page) });
  expect(now.files).toEqual([]);
});

test("one slider moves both videos, and a new recording goes with the answer", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const client = clientOf(page);
  await api.actOnReport(report.id, { action: "accept" }, { client });
  const before = await addVideo(page, report.id, "before");
  const after = await addVideo(page, report.id, "after");
  await page.goto(`/reports/${report.id}/hand-over`);
  await page.getByLabel("What did you change?").fill("A fix");
  await page.getByLabel("Commit").fill("abc1234");
  // The recordings are chosen already.
  await page.getByRole("button", { name: "Hand over for checking" }).click();
  await page.getByRole("link", { name: "Compare before and after" }).click();

  const videos = page.locator("video");
  await expect(videos).toHaveCount(2);
  const ready = () =>
    videos.evaluateAll((all) => all.every((each) => (each as HTMLVideoElement).readyState > 0));
  await expect.poll(ready).toBe(true);
  await page.getByRole("slider", { name: "Time in the recording" }).focus();
  await page.keyboard.press("End");
  const times = () =>
    videos.evaluateAll((all) => all.map((each) => (each as HTMLVideoElement).currentTime));
  await expect.poll(async () => Math.min(...(await times()))).toBeGreaterThan(1.5);
  await expectAccessible(page);

  const recheck = await addVideo(page, report.id, "recheck");
  await page.reload();
  await page.getByRole("button", { name: "Still broken" }).click();
  const dialog = page.getByRole("dialog", { name: "Still broken: attempt 1" });
  await expect(dialog.getByRole("checkbox", { name: /Add the new recording/ })).toBeChecked();
  await dialog.getByLabel("What did you see?").fill("The same");
  await dialog.getByRole("button", { name: "Still broken" }).click();
  await expect(page.getByText("You said it is still broken")).toBeVisible();
  const [attempt] = (await api.getReport(report.id, undefined, { client })).untrusted.attempts;
  expect(attempt!.handover.before).toEqual({ kind: "capture", capture_id: before });
  expect(attempt!.handover.after).toEqual({ kind: "capture", capture_id: after });
  expect(attempt!.verdict!.recheck_capture_id).toBe(recheck);
});

test("the video goes on where it was after a look at a picture", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const file = await readFile(VIDEO);
  const video = { kind: "video", media_type: "video/webm", bytes: file.length, surface: "tab" };
  const { report, uploads } = await newReport(page, "Video and picture", {
    duration_ms: 2000,
    not_captured: [],
    steps: [],
    network: [],
    logs: [],
    assets: [
      { ...video, started_ms: 0, duration_ms: 2000, microphone: false, page_sound: false },
      { kind: "screenshot", media_type: "image/png", bytes: PIXEL.length, taken_ms: 1000 },
    ],
  });
  for (const [at, body] of [file, PIXEL].entries()) {
    const { url, method, headers, asset_id } = uploads[at]!;
    expect((await fetch(url, { method, headers, body })).status).toBe(200);
    await api.completeAsset(asset_id, { client: clientOf(page) });
  }
  await page.goto(`/reports/${report.id}`);
  const player = page.locator("video");
  const slider = page.locator("[data-tour=timeline] input");
  const seconds = () => player.evaluate((element: HTMLVideoElement) => element.currentTime);
  await expect.poll(() => player.evaluate((each: HTMLVideoElement) => each.readyState)).not.toBe(0);
  await player.evaluate((element: HTMLVideoElement) => (element.currentTime = 1.5));
  await expect(slider).toHaveValue("1500");

  await page.getByRole("button", { name: "Screenshot" }).click();
  await expect(page.getByRole("img", { name: "The bug: Screenshot" })).toBeVisible();
  await page.getByRole("button", { name: "Video" }).click();
  await expect.poll(seconds).toBeCloseTo(1.5, 1);
  await expect(slider).toHaveValue("1500");
});

test("only QA is asked for an answer", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { fix } = await newFixer(page, report.id);
  await fix("A try");
  // The server decides who has the QA role. Here it says that this person has not.
  await page.route(`**/api/v1/reports/${report.id}`, async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as api.Report;
    body.report.possible_actions = [];
    await route.fulfill({ response: answer, json: body });
  });
  await page.goto(`/reports/${report.id}/check`);
  await expect(page.getByText("Someone with the QA role answers this")).toBeVisible();
  await expect(page.getByRole("button", { name: "It's fixed" })).toBeHidden();
});

test("a person assigns a teammate, gives a report back, and the history says so", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Assign a teammate" }).click();
  const assign = page.getByRole("dialog", { name: "Assign a teammate" });
  await assign.getByLabel("Who should fix this?").selectOption("You");
  await expectAccessible(page);
  await assign.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Assigned to you. Anyone can still take it.")).toBeVisible();

  await page.getByRole("button", { name: "Hand to AI" }).click();
  const ai = page.getByRole("dialog", { name: "Run this where your AI works" });
  await expect(ai.getByText(`usetarsee report show ${report.id}`)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Fix it myself" }).click();
  await page.getByRole("button", { name: "Give it back" }).click();
  const back = page.getByRole("dialog", { name: "Give it back" });
  await back.getByLabel("Should QA close it?").selectOption("Yes: Duplicate");
  await back.getByLabel("Why do you give it back?").fill("Same as the other one");
  await back.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByText("You asked to close this report. Duplicate")).toBeVisible();
  const history = page.getByText("You gave it back and proposed to close it as Duplicate");
  await expect(history).toBeVisible();
});

test("the list shows one status at a time", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newReport(page, "Still open");
  const { report } = await newReport(page, "Has a fix");
  await (await newFixer(page, report.id)).fix("A try");
  await page.reload();
  const list = page.getByRole("list", { name: "Reports" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  const filter = page.getByRole("navigation", { name: "Filter reports" });
  await filter.getByRole("link", { name: "Needs a check" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("Has a fix");
  await expectAccessible(page);
  await filter.getByRole("link", { name: "Closed" }).click();
  await expect(page.getByText("No report matches")).toBeVisible();
  await expect(filter.getByRole("link", { name: "Closed" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("an event shows its details, and the filter keeps only errors", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  await page.goto(`/reports/${report.id}`);
  const details = page.getByRole("region", { name: "Selected event" });
  // Without a video, the page starts where it went wrong.
  await expect(details).toContainText("DELETE /api/orders/current returned 500");
  const events = page.locator("[data-tour=events]");
  await events.getByLabel("Show").selectOption("failed");
  await expect(events.getByRole("button")).toHaveCount(2);
  await events.getByRole("button").last().click();
  await expect(details).toContainText("at total (cart.js:41:12)");
});
