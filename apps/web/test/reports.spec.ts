import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, type Page, type Request } from "@playwright/test";
import { NEVER_COLLECTED } from "@bugmata/contract";
import * as api from "@bugmata/contract/client";
import { sampleCapture } from "@bugmata/contract/samples";
import { clientOf, expectAccessible, newFixer, newReport, signIn, test } from "./person.ts";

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
  await expect(
    page.locator("#main").getByRole("heading", { name: "You're fixing this one" }),
  ).toBeVisible();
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
  await expect(page.getByRole("alert")).toContainText("Add a link to try it");
  await page.getByLabel("Commit").fill("ABC1234");
  await page.getByLabel("I have a test like that").check();
  await expectAccessible(page);
  await page.getByLabel("What does it check?").fill("Clears the order and looks for a total of 0");
  await page.getByLabel("Where is the test?").fill("e2e/clear.spec.ts");
  await page.getByLabel("Runs before the fix").fill("2");
  await page.getByLabel("Runs after the fix").fill("5");
  await send.click();
  // Fewer than three runs prove nothing, so the browser keeps the form here.
  await expect(page.getByLabel("Runs before the fix")).toBeFocused();
  await page.getByLabel("Runs before the fix").fill("3");
  await send.click();

  await expect(page.getByText("Handed over. QA takes it from here")).toBeVisible();
  await expect(page.locator("#report-status")).toBeFocused();
  await page.getByRole("link", { name: "Compare before and after" }).click();
  await expect(page).toHaveURL(/\/check\?attempt=1$/);
  await expect(page.getByText("“The old version is gone”")).toBeVisible();
  await expect(page.getByRole("img", { name: "After the fix: Screenshot" })).toBeVisible();
  await expect(page.getByText("We haven't checked or cleaned them")).toBeVisible();
  await expect(page.getByText("1 failed request and 1 uncaught error")).toBeVisible();
  await expect(page.getByText("abc1234")).toBeVisible();
  await expect(page.getByText("“Clears the order and looks for a total of 0”")).toBeVisible();
  await expect(page.getByText("It failed 3 of 3 times before the fix")).toContainText(
    "passed 5 of 5 times after it",
  );
  await expect(page.getByText("The fixer ran this test, we didn't")).toBeVisible();
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);

  await page.getByRole("button", { name: "It's fixed" }).click();
  await expect(page.locator("#report-status")).toBeFocused();
  await expect(page.getByText("You said it's fixed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Still broken" })).toBeHidden();
});

test("an engineer saves the draft of a test, also for a report with many steps", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  const steps = Array.from({ length: 130 }, (_, index) => ({
    t_ms: index * 1000,
    action: "click" as const,
    role: "button",
    name: `Step ${index + 1}`,
  }));
  const { report } = await newReport(page, "Many steps", { steps });
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Fix it myself" }).click();
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a test draft" }).click();
  const draft = await saved;
  expect(draft.suggestedFilename()).toBe(`bugmata-${report.number}.spec.ts`);
  const text = await readFile(await draft.path(), "utf8");
  expect(text).toContain('name: "Step 1", exact');
  expect(text).toContain('name: "Step 130", exact');
  await expect(page.getByText("Fill in 2 places before you run it")).toBeVisible();
  await expectAccessible(page);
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

  // One recording comes late, and still follows the slider.
  const late = Promise.withResolvers<void>();
  await page.route(`**/reports/*?capture_id=${after}`, async (route) => {
    await late.promise;
    await route.continue();
  });
  await page.reload();
  const slider = page.getByRole("slider", { name: "Time in the recording" });
  await slider.focus();
  await page.keyboard.press("End");
  late.resolve();
  const videos = page.locator("video");
  await expect(videos).toHaveCount(2);
  const ready = () =>
    videos.evaluateAll((all) => all.every((each) => (each as HTMLVideoElement).readyState > 0));
  await expect.poll(ready).toBe(true);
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
  await expect(page.getByText("You said it's still broken")).toBeVisible();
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

  // The link still works, so a new one would not help.
  await player.dispatchEvent("error");
  await expect(page.getByText("This file didn't load.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(player).toBeVisible();
  await expect(page.locator("[data-keeps-focus]")).toBeFocused();
});

/** Counts what goes to the storage, and lets a test break some of it. */
async function watchStorage(page: Page, answer: (count: number) => Promise<boolean>) {
  let count = 0;
  await page.route(/\/bugmata-[^/]+\/.*X-Amz-/, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    count += 1;
    return (await answer(count)) ? route.continue() : route.abort();
  });
  return () => count;
}

/** The page asks the server again when a person comes back to it after a while. */
const comeBack = (page: Page) =>
  page.evaluate(() => {
    const later = Date.now() + 60_000;
    Date.now = () => later;
    window.dispatchEvent(new Event("visibilitychange"));
  });

/** What the page asked for, and when. A lost answer is hard to explain without it. */
const requests = new WeakMap<Page, string[]>();
function recordRequests(page: Page) {
  const list: string[] = [];
  requests.set(page, list);
  const record = (what: string) => (request: Request) => {
    // Without the query, because an upload address holds a signature.
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/assets/")) return;
    list.push(`${new Date().toISOString().slice(17, 23)} ${what} ${request.method()} ${pathname}`);
  };
  page.on("request", record("asked "));
  page.on("requestfinished", record("done  "));
  page.on("requestfailed", record("failed"));
}
test.afterEach(({ page }, info) => {
  const list = requests.get(page);
  if (!list || info.status === info.expectedStatus) return;
  console.log(`Requests of "${info.title}":\n${list.slice(-40).join("\n")}`);
});

async function openHandOver(page: Page) {
  recordRequests(page);
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  await api.actOnReport(report.id, { action: "accept" }, { client: clientOf(page) });
  await page.goto(`/reports/${report.id}/hand-over`);
  await page.getByLabel("What did you change?").fill("A fix");
  await page.getByLabel("Commit").fill("abc1234");
  const before = page.getByRole("group", { name: "Before the fix" });
  await before.getByLabel("I can't show it").check();
  await before.getByLabel("Why not?").fill("Gone");
  return {
    report,
    files: page.getByRole("group", { name: "After the fix" }).getByLabel("Files"),
    send: page.getByRole("button", { name: "Hand over for checking" }),
  };
}

test("a second try sends no file twice when the server did not hear that it arrived", async ({
  page,
}) => {
  const { files, send } = await openHandOver(page);
  const puts = await watchStorage(page, async () => true);
  await page.route("**/complete", (route) => route.abort(), { times: 1 });
  await files.setInputFiles(picture);
  await send.click();
  await expect(page.getByRole("alert")).toBeVisible();
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  expect(puts()).toBe(1);
});

test("a second try waits for the files that are still on their way", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const slow = Promise.withResolvers<void>();
  const puts = await watchStorage(page, async (count) => {
    if (count === 1) return false;
    if (count === 2) await slow.promise;
    return true;
  });
  await files.setInputFiles([picture, { ...picture, name: "second.png" }]);
  await send.click();
  await expect.poll(puts).toBe(2);
  await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
  slow.resolve();
  await expect(page.getByRole("alert")).toContainText("could not be sent");
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  expect(puts()).toBe(3);
  const now = await api.getReport(report.id, undefined, { client: clientOf(page) });
  expect(now.files).toHaveLength(2);
});

test("a handover whose answer got lost still counts, and a bad address names its field", async ({
  page,
}) => {
  const { report, files, send } = await openHandOver(page);
  // The server replaces what cannot be seen, such as the end of this heart.
  await page.getByLabel("What did you change?").fill("Fixed the heart \u2764\uFE0F");
  await files.setInputFiles(picture);
  await page.getByLabel("Pull request").fill("ftp://shop.example/fix");
  await send.click();
  await expect(page.getByRole("alert")).toContainText("Pull request: ");
  await page.getByLabel("Pull request").fill("https://shop.example/fix?a=1");
  await page.route(
    "**/actions",
    async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      // The connection is still bad when the page asks what happened.
      await page.route(`**/reports/${report.id}`, (each) => each.abort(), { times: 1 });
      await route.abort();
    },
    { times: 1 },
  );
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  await page.getByRole("link", { name: "Compare before and after" }).click();
  const link = page.getByRole("link", { name: "https://shop.example/fix?a=1" });
  await expect(link).toHaveAttribute("href", "https://shop.example/fix?a=1");
});

test("a lost answer is not judged by what the page asked before", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  await files.setInputFiles(picture);
  const asked = Promise.withResolvers<void>();
  const slow = Promise.withResolvers<void>();
  await page.route(
    `**/reports/${report.id}`,
    async (route) => {
      const old = await route.fetch();
      asked.resolve();
      await slow.promise;
      // The page may have stopped waiting for it.
      await route.fulfill({ response: old }).catch(() => {});
    },
    { times: 1 },
  );
  await comeBack(page);
  await asked.promise;
  await page.route(
    "**/actions",
    async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort();
      setTimeout(slow.resolve, 300);
    },
    { times: 1 },
  );
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
});

test("a handover that nobody could check is sent again as it was", async ({ page }) => {
  const { report, send } = await openHandOver(page);
  await addVideo(page, report.id, "after");
  await page.reload();
  await page.getByLabel("What did you change?").fill("A fix");
  await page.getByLabel("Commit").fill("abc1234");
  const before = page.getByRole("group", { name: "Before the fix" });
  await before.getByLabel("I can't show it").check();
  await before.getByLabel("Why not?").fill("Gone");
  // The server takes it, but neither its answer nor the question after it gets through.
  const gone = Promise.withResolvers<void>();
  let asked = 0;
  const loseQuestions = async () => {
    await page.route(`**/reports/${report.id}`, async (route) => {
      asked += 1;
      if (asked === 2) await gone.promise;
      await route.abort();
    });
  };
  await page.route(
    "**/actions",
    async (route) => {
      await route.fetch();
      await loseQuestions();
      await route.abort();
    },
    { times: 1 },
  );
  await send.click();
  await expect(page.getByRole("status")).toContainText("Checking if your fix arrived");
  gone.resolve();
  // The page pauses between its questions. Only then the time for the message begins.
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("alert")).toContainText("We don't know if your fix arrived");
  await expect(page.getByRole("alert")).not.toContainText("It wasn't handed over");
  await expect(page.getByRole("status")).toBeEmpty();
  // The connection is back.
  await page.unroute(`**/reports/${report.id}`);
  await comeBack(page);
  const after = page.getByRole("group", { name: "After the fix" });
  await expect(after.getByLabel("Recording", { exact: true })).toContainText("attempt 1");
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
});

test("a changed form still says that the fix had arrived", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const address = `**/reports/${report.id}`;
  await files.setInputFiles(picture);
  await page.route(
    "**/actions",
    async (route) => {
      await route.fetch();
      await page.route(address, (each) => each.abort());
      await route.abort();
    },
    { times: 1 },
  );
  const alert = page.getByRole("alert");
  const waiting = { timeout: 15_000 };
  await send.click();
  await expect(alert).toContainText("We don't know if your fix arrived", waiting);
  // Neither a new file nor an empty field gets as far as the handover itself.
  await page.route("**/files", (route) => route.abort(), { times: 1 });
  await files.setInputFiles({ ...picture, name: "second.png" });
  await send.click();
  await expect(page.getByRole("status")).toContainText("Checking");
  await expect(alert).toContainText("We don't know if your fix arrived", waiting);
  await page.getByLabel("Commit").fill("");
  await send.click();
  await expect(alert).toContainText("Add a link to try it", waiting);
  await expect(alert).toContainText("We don't know if your fix arrived");
  // The connection is back, and QA was faster.
  await page.unroute(address);
  await api.actOnReport(report.id, { action: "confirm", attempt: 1 }, { client: clientOf(page) });
  await page.getByLabel("Commit").fill("abc1234");
  await page.getByLabel("What did you change?").fill("Another text");
  await send.click();
  await expect(alert).toContainText("Another fix from you is already there");
  await alert.getByRole("link", { name: "See what arrived" }).click();
  await expect(page.locator("#report-status")).toBeVisible();
});

test("the page never mixes up two tries without an answer", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const address = `**/reports/${report.id}`;
  const alert = page.getByRole("alert");
  const pullRequest = page.getByLabel("Pull request");
  const waiting = { timeout: 15_000 };
  await files.setInputFiles(picture);
  let arrives = false;
  await page.route("**/actions", async (route) => {
    if (arrives) await route.fetch();
    await route.abort();
  });
  // The first try never reaches the server, but the second one does.
  await pullRequest.fill("https://shop.example/pull/1");
  await send.click();
  await expect(alert).toContainText("It hasn't arrived so far");
  arrives = true;
  await page.route(address, (route) => route.abort());
  await pullRequest.fill("https://SHOP.example/pull/2");
  await send.click();
  await expect(alert).toContainText("We don't know if your fix arrived", waiting);
  await page.unroute(address);
  await pullRequest.fill("https://shop.example/pull/1");
  await send.click();
  await expect(alert).toContainText("Another fix from you is already there");
  await pullRequest.fill("https://SHOP.example/pull/2");
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  const { untrusted } = await api.getReport(report.id, undefined, { client: clientOf(page) });
  expect(untrusted.attempts).toHaveLength(1);
  expect(untrusted.attempts[0]?.handover.pull_request_url).toBe("https://shop.example/pull/2");
});

test("a changed test counts as another try, but a space around it does not", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const address = `**/reports/${report.id}`;
  const alert = page.getByRole("alert");
  const waiting = { timeout: 15_000 };
  await files.setInputFiles(picture);
  await page.getByLabel("I have a test like that").check();
  await page.getByLabel("What does it check?").fill("Opens the second order");
  await page.getByLabel("Where is the test?").fill("e2e/orders.spec.ts");
  await page.getByLabel("Runs before the fix").fill("3");
  await page.getByLabel("Runs after the fix").fill("3");
  await page.route("**/actions", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.route(address, (route) => route.abort());
  await send.click();
  await expect(alert).toContainText("We don't know if your fix arrived", waiting);
  await page.unroute(address);
  await page.getByLabel("Runs after the fix").fill("5");
  await send.click();
  await expect(alert).toContainText("Another fix from you is already there");
  await page.getByLabel("Runs after the fix").fill("3");
  await page.getByLabel("Where is the test?").fill("e2e/orders.spec.ts ");
  // Now the server answers, and refuses a second handover.
  await page.unroute("**/actions");
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
});

test("a fix that QA turned down does not count as this one", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const client = clientOf(page);
  const alert = page.getByRole("alert");
  await files.setInputFiles(picture);
  let arrives = true;
  await page.route("**/actions", async (route) => {
    if (arrives) await route.fetch();
    await route.abort();
  });
  await page.route(`**/reports/${report.id}`, (route) => route.abort());
  await send.click();
  await expect(alert).toContainText("We don't know if your fix arrived", { timeout: 15_000 });
  await api.actOnReport(
    report.id,
    { action: "still_broken", attempt: 1, note: "Still there" },
    { client },
  );
  await page.unroute(`**/reports/${report.id}`);
  arrives = false;
  await send.click();
  await expect(alert).toContainText("It hasn't arrived so far");
  await api.actOnReport(report.id, { action: "accept" }, { client });
  await send.click();
  await expect(page.getByRole("button", { name: "Sending…" })).toBeHidden();
  await expect(alert).toContainText("It hasn't arrived so far");
});

test("a person who leaves during an upload stays where they went", async ({ page }) => {
  const { files, send } = await openHandOver(page);
  const slow = Promise.withResolvers<void>();
  await watchStorage(page, async () => {
    await slow.promise;
    return true;
  });
  await files.setInputFiles(picture);
  await send.click();
  await page.getByRole("link", { name: "My first project" }).click();
  await expect(page).toHaveURL(/\/projects\//);
  slow.resolve();
  await expect(page.getByText("Handed over. QA takes it from here")).toBeVisible();
  await expect(page).toHaveURL(/\/projects\//);
});

test("a new attempt does not offer the recording of the one before", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const client = clientOf(page);
  const act = (action: api.Action) => api.actOnReport(report.id, action, { client });
  await act({ action: "accept" });
  const old = await addVideo(page, report.id, "after");
  const none = { kind: "none", reason: "-" } as const;
  const after = { kind: "capture", capture_id: old } as const;
  await act({
    action: "hand_over",
    handover: { note: "First", commit: "abc1234", before: none, after },
  });
  await act({ action: "still_broken", attempt: 1, note: "No" });
  await act({ action: "accept" });
  await page.goto(`/reports/${report.id}/hand-over`);
  const side = page.getByRole("group", { name: "After the fix" });
  await expect(side.getByLabel("Attach pictures or video")).toBeChecked();
  await side.getByLabel("Use a recording from the extension").check();
  await expect(side.getByLabel("Recording", { exact: true })).toContainText("shown for attempt 1");

  // The tools of a fixer can still send the old one, so QA hears about it.
  await act({
    action: "hand_over",
    handover: { note: "Second", commit: "abc1234", before: none, after },
  });
  await page.goto(`/reports/${report.id}/check`);
  await expect(page.getByText("Attempt 1 already showed this.")).toBeVisible();
});

test("QA hears when some or all files are from an older attempt", async ({ page }) => {
  const { report, files, send } = await openHandOver(page);
  const before = page.getByRole("group", { name: "Before the fix" });
  await before.getByLabel("Attach pictures or video").check();
  await before.getByLabel("Files").setInputFiles({ ...picture, name: "before.png" });
  await files.setInputFiles(picture);
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  const client = clientOf(page);
  const { handover } = (await api.getReport(report.id, undefined, { client })).untrusted
    .attempts[0]!;
  if (handover.before.kind !== "files" || handover.after.kind !== "files") throw new Error("files");
  const [first, second] = [handover.before.file_ids, handover.after.file_ids];
  const act = (action: api.Action) => api.actOnReport(report.id, action, { client });
  for (const [attempt, file_ids, text] of [
    [1, [...first, ...second], "Attempt 1 already showed some of this."],
    [2, [...first, ...second], "Attempt 2 already showed this."],
  ] as const) {
    await act({ action: "still_broken", attempt, note: "No" });
    await act({ action: "accept" });
    await act({
      action: "hand_over",
      handover: { ...handover, after: { kind: "files", file_ids: [...file_ids] } },
    });
    await page.goto(`/reports/${report.id}/check`);
    await expect(page.getByText(text)).toBeVisible();
  }
});

test("a recording that arrives while the form is open can be handed over", async ({ page }) => {
  const { report, send } = await openHandOver(page);
  // A try that the form itself refuses sends nothing, so it settles nothing either.
  await page
    .getByRole("group", { name: "After the fix" })
    .getByLabel("Files")
    .evaluate((input) => {
      input.removeAttribute("required");
    });
  await send.click();
  await expect(page.getByRole("alert")).toContainText("choose a file");
  const added = await addVideo(page, report.id, "after");
  await comeBack(page);
  const side = page.getByRole("group", { name: "After the fix" });
  await expect(side.getByLabel("Use a recording from the extension")).toBeChecked();
  await send.click();
  await expect(page.locator("#report-status")).toBeFocused();
  const now = await api.getReport(report.id, undefined, { client: clientOf(page) });
  expect(now.untrusted.attempts[0]!.handover.after).toEqual({ kind: "capture", capture_id: added });
});

test("a close that comes too late says why and keeps its text", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { fix } = await newFixer(page, report.id);
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Close report" }).click();
  const dialog = page.getByRole("dialog", { name: "Close report" });
  const why = dialog.getByLabel("Why is there nothing to fix?");
  await why.fill("Works as designed");
  await fix("Someone was faster");
  await dialog.getByRole("button", { name: "Close report" }).click();
  await expect(page.locator("#report-status")).toContainText("Needs a check");
  await expect(dialog.getByRole("alert")).toContainText("not possible now");
  await expect(why).toHaveValue("Works as designed");
  await page.keyboard.press("Escape");
  await expect(page.locator("#report-status")).toBeFocused();
});

test("the check page says what was taken out of a recording", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const client = clientOf(page);
  await api.actOnReport(report.id, { action: "accept" }, { client });
  const capture = {
    ...sampleCapture,
    logs: [],
    network: [],
    assets: [],
    removed: { requests: 1, logs: 1 },
    client_id: crypto.randomUUID(),
    captured_at: new Date().toISOString(),
  } as unknown as api.Capture;
  const added = await api.addCapture(report.id, { role: "after", capture }, { client });
  const none = { kind: "none", reason: "-" } as const;
  const after = { kind: "capture", capture_id: added.capture.id } as const;
  const handover = { note: "A fix", commit: "abc1234", before: none, after };
  await api.actOnReport(report.id, { action: "hand_over", handover }, { client });
  // The first answer about the recording fails.
  await page.route("**/reports/*?capture_id=*", (route) => route.fulfill({ status: 400 }), {
    times: 1,
  });
  await page.goto(`/reports/${report.id}/check`);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Removed before it was sent: requests (1), console")).toBeVisible();
  await expect(page.getByText("No failed requests or uncaught errors.")).toBeHidden();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Can't check it" }).click();
  await page.getByLabel("Why can't you check it?").fill("The requests are gone");
  await page.getByRole("dialog").getByRole("button", { name: "Can't check it" }).click();
  await expect(page.getByText("You couldn't check it: The requests are gone")).toBeVisible();
});

test("the check page has no doubts about a recording where nothing went wrong", async ({
  page,
}) => {
  await page.goto("/");
  await signIn(page);
  // What the extension says about every recording without a video and a picture.
  const extras = ["screenshot", "video", "microphone", "page_sound"];
  const { report } = await newReport(page, "Clean", {
    not_captured: [...NEVER_COLLECTED, ...extras],
    logs: [],
    network: [],
  });
  const { fix } = await newFixer(page, report.id);
  await fix("A fix");
  await page.goto(`/reports/${report.id}/check`);
  await expect(page.getByText("No failed requests or uncaught errors.")).toBeVisible();
  await expect(page.getByText("parts are missing")).toBeHidden();
});

test("text around a report id in a link opens nothing", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  for (const rest of ["", "/check", "/hand-over"]) {
    await page.goto(`/reports/${report.id}%23%3B%20echo%20hi${rest}`);
    await expect(page.getByRole("heading", { name: "There's nothing here" })).toBeVisible();
  }
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Hand to AI" }).click();
  await expect(page.getByText(`bugmata report show ${report.id}`, { exact: true })).toBeVisible();
});

test("the focus stays when someone else is faster", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { act } = await newFixer(page, report.id);
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Assign a teammate" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: "Assign a teammate" });
  await dialog.getByLabel("Who should fix this?").selectOption({ label: "You" });
  await page.route("**/actions", (route) => route.abort(), { times: 1 });
  const save = dialog.getByRole("button", { name: "Save" });
  await save.press("Enter");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(save).toBeFocused();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Fix it myself" }).focus();
  await act({ action: "accept" });
  await comeBack(page);
  await expect(page.getByRole("button", { name: "Fix it myself" })).toBeHidden();
  await expect(page.locator("#report-status")).toBeFocused();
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
  await expect(page.getByText("Someone with the QA role has to answer this")).toBeVisible();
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
  await expect(page.getByText("Assigned to you, but anyone can still take it.")).toBeVisible();

  await page.getByRole("button", { name: "Hand to AI" }).click();
  const ai = page.getByRole("dialog", { name: "Run this where your AI works" });
  await expect(ai.getByText(`bugmata report show ${report.id}`)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Fix it myself" }).click();
  await page.getByRole("button", { name: "Give it back" }).click();
  const back = page.getByRole("dialog", { name: "Give it back" });
  await back.getByLabel("Should QA close it?").selectOption("Yes: Duplicate");
  await back.getByLabel("Why are you giving it back?").fill("Same as the other one");
  await back.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByText("You asked to close this report. Duplicate")).toBeVisible();
  const history = page.getByText("You gave it back and asked to close it as Duplicate");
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
  await expect(page.getByText("Nothing matches")).toBeVisible();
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

test("a double click takes a report once", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") asked.push(request.url());
  });
  await page.goto(`/reports/${report.id}`);
  await page.getByRole("button", { name: "Fix it myself" }).dblclick();
  await expect(page.getByRole("link", { name: "Hand over for checking" })).toBeVisible();
  await expect(page.getByText("That didn't work")).toHaveCount(0);
  expect(asked).toHaveLength(1);
});
