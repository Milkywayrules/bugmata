import { expect, type Locator, type Page } from "@playwright/test";
import { checkPage, expectAccessible, openPopup, server, test } from "./chrome.ts";
import { download, read, readReport, SECRETS } from "./reports.ts";

async function makeTheBugHappen(shop: Page) {
  await shop.getByLabel("Email").fill("qa.person@example.test");
  await shop.getByLabel("Password").fill("hunter2hunter2");
  await shop.getByLabel("Country").focus();
  await shop.keyboard.press("ArrowDown");
  await shop.getByLabel("I agree").check();
  await shop.getByRole("button", { name: "Open Priya Raman" }).click();
  await shop.getByRole("button", { name: "Pay" }).click();
  // Long enough for the answer, the message and the error.
  await shop.waitForTimeout(400);
}

async function fillIn(check: Page, title = "Paying fails") {
  await check.getByLabel("Title").fill(title);
  await check.getByLabel("expect").fill("I see a receipt.");
  await check.getByLabel("happened").fill("Nothing happens.");
}

/** What the server has after QA pressed Submit. */
async function arrived(check: Page) {
  const open = check.getByRole("link", { name: "Open the report" });
  await expect(open).toBeVisible({ timeout: 15_000 });
  return readReport((await open.getAttribute("href"))!);
}

async function record(shop: Page) {
  await (await openPopup(shop)).press("Record");
  // The popup closes when the recording runs.
  await expect.poll(() => badge(shop)).toBe("REC");
}

/** What our button in the toolbar shows. */
const badge = (page: Page) =>
  page
    .context()
    .serviceWorkers()[0]!
    .evaluate(() =>
      (globalThis as never as typeof globalThis & Chrome).chrome.action.getBadgeText({}),
    );
interface Chrome {
  chrome: { action: { getBadgeText: (of: object) => Promise<string> } };
}

async function stop(page: Page) {
  await (await openPopup(page)).press("Stop and check");
  return checkPage(page.context());
}

const submit = (check: Page) => check.getByRole("button", { name: "Submit" }).click();

/** The color of a few places in a picture, each given as a share of its size. */
const colorsIn = (page: Page, picture: Buffer, places: [number, number][]) =>
  page.evaluate(
    async ([data, spots]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return spots.map(([x, y]) =>
        [...context.getImageData(x * image.width, y * image.height, 1, 1).data]
          .slice(0, 3)
          .join(","),
      );
    },
    [picture.toString("base64"), places] as const,
  );

/** How light the picture of a video is at a time, from 0 to 255. Below 0 counts from the end. */
const lightAt = (player: Locator, seconds: number) =>
  player.evaluate(async (video: HTMLVideoElement, time) => {
    const there = new Promise((resolve) => {
      video.addEventListener("seeked", resolve, { once: true });
    });
    video.currentTime = time < 0 ? video.duration + time : time;
    await there;
    const context = new OffscreenCanvas(1, 1).getContext("2d")!;
    context.drawImage(video, 0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[0]!;
  }, seconds);

test("records a bug, shows everything and sends it", async ({ shop }) => {
  await record(shop);
  await makeTheBugHappen(shop);
  const check = await stop(shop);
  await expectAccessible(check);
  const text = await check.locator("body").innerText();
  for (const secret of SECRETS) expect(text).not.toContain(secret);
  await submit(check);
  await expect(check.getByLabel("Title")).toBeFocused();
  await expect(check.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
  await fillIn(check);
  await submit(check);
  const { report, steps, requests, logs, all } = await arrived(check);
  await expectAccessible(check);

  for (const secret of SECRETS) expect(all).not.toContain(secret);
  expect(steps.map(({ action, name }) => `${action} ${name}`)).toEqual([
    "type Email",
    "type Password",
    "key Country",
    "select Country",
    "check I agree",
    "click Open Priya Raman",
    "click Pay",
  ]);
  expect(requests).toMatchObject([
    {
      method: "POST",
      url: `http://${server}/shop/pay?email=[masked]&token=[masked]`,
      status: 500,
      request_headers: { "content-type": "application/json" },
    },
  ]);
  expect(logs).toMatchObject([
    { kind: "error", text: "payment failed for [masked] with [masked]: 500" },
    { kind: "exception", text: "TypeError: cart.total is not a function" },
  ]);
  expect(report.untrusted.page.missing_frames).toEqual([
    `http://${server}`.replace("localhost", "127.0.0.1"),
  ]);
  expect(report.capture.assets).toMatchObject([{ kind: "screenshot", state: "ready" }]);
  expect(await badge(shop)).toBe("");
});

test("leaves out what QA hides, removes and covers", async ({ shop }) => {
  await record(shop);
  await makeTheBugHappen(shop);
  await (await openPopup(shop)).press("Take a screenshot");
  const check = await stop(shop);
  await fillIn(check);

  const names = check.locator("section", { hasText: "Names on what you clicked" });
  await names
    .getByRole("listitem")
    .filter({ hasText: "Priya" })
    .getByRole("button", { name: /Hide/ })
    .click();
  const list = check.getByRole("list", { name: "Everything that was recorded" });
  await expect(list).not.toContainText("Priya");
  await list
    .getByRole("listitem")
    .filter({ hasText: "/shop/pay" })
    .getByRole("button", { name: /Remove/ })
    .click();
  await check.getByRole("button", { name: "Hide the page title" }).click();
  await check.getByRole("button", { name: /^Remove Screenshot 2/ }).click();

  // One box with the mouse, over the left upper part.
  await check.getByRole("button", { name: /on Screenshot 1/ }).click();
  const editor = check.getByRole("dialog");
  const picture = (await editor.locator("svg[viewBox^='0 0 1']").last().boundingBox())!;
  const spot = (x: number, y: number) =>
    [picture.x + picture.width * x, picture.y + picture.height * y] as const;
  await check.mouse.move(...spot(0.02, 0.02));
  await check.mouse.down();
  await check.mouse.move(...spot(0.2, 0.2), { steps: 4 });
  await check.mouse.move(...spot(0.4, 0.3));
  await check.mouse.up();
  // And one with the keyboard, which starts in the middle and moves down.
  await editor.getByRole("button", { name: "Add a box in the middle" }).press("Enter");
  await expect(editor.getByRole("group", { name: /^Cover box 2/ })).toBeFocused();
  for (let press = 0; press < 20; press++) await check.keyboard.press("ArrowDown");
  await expectAccessible(check);
  await editor.getByRole("button", { name: "Done" }).click();
  await expect(editor).toBeHidden();

  // All of it is still there after the page is opened again.
  await check.reload();
  await expect(check.getByLabel("Title")).toHaveValue("Paying fails");
  await submit(check);
  const { report, steps, requests, all } = await arrived(check);
  expect(all).not.toContain("Priya");
  expect(all).not.toContain("Test shop");
  expect(steps.find((step) => step.name_removed)).toMatchObject({
    action: "click",
    role: "button",
  });
  expect(requests).toEqual([]);
  expect(report.missing).toContainEqual({ what: "requests", why: "removed_by_qa", count: 1 });
  const [asset, ...others] = report.capture.assets;
  expect(others).toEqual([]);
  const covered = await colorsIn(shop, await download(asset!), [
    [0.1, 0.1],
    [0.5, 0.85],
    [0.5, 0.45],
  ]);
  expect(covered).toEqual(["24,23,25", "24,23,25", "255,255,255"]);
});

test("pauses on a site that QA did not allow", async ({ shop }) => {
  await record(shop);
  await shop.getByRole("link", { name: "Help on another site" }).click();
  await expect.poll(() => badge(shop)).toBe("II");
  await shop.getByRole("button", { name: "Open Priya Raman" }).click();
  expect(await (await openPopup(shop)).text()).toContain("Nothing is recorded here");
  await shop.goto(`http://${server}/shop?step=2`);
  await expect.poll(() => badge(shop)).toBe("REC");
  await shop.getByLabel("I agree").check();
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  expect(steps.map(({ action }) => action)).toEqual(["click", "paused", "navigate", "check"]);
  expect(steps[1]!.until_ms).toBeGreaterThan(steps[1]!.t_ms);
  expect(all).not.toContain("Priya");
});

test("stops reading a site at once when QA takes the permission back", async ({
  settings,
  shop,
}) => {
  await record(shop);
  await settings.reload();
  await expect(settings.getByRole("heading", { name: "Sites you allowed" })).toBeVisible();
  await expectAccessible(settings);
  await settings.getByRole("button", { name: "Remove localhost" }).click();
  await expect(settings.getByRole("heading", { name: "Sites you allowed" })).toHaveCount(0);
  await makeTheBugHappen(shop);
  const check = await stop(shop);
  const list = check.getByRole("list", { name: "Everything that was recorded" });
  await expect(list).toContainText("Recording paused on a site that is not allowed");
  await expect(list).not.toContainText(/Clicked|Typed|POST/);
});

test("takes only a screenshot, without a right to read the site", async ({ shop }) => {
  await shop.goto(`http://${server.replace("localhost", "127.0.0.1")}/shop`);
  await (await openPopup(shop)).press("Screenshot");
  const check = await checkPage(shop.context());
  await expectAccessible(check);
  await fillIn(check);
  await submit(check);
  const { report } = await arrived(check);
  expect(report.capture.kind).toBe("screenshot");
  expect(report.missing).toContainEqual({ what: "steps", why: "not_recorded" });
});

test("sends again after the connection broke, and makes one report", async ({ context, shop }) => {
  await record(shop);
  await makeTheBugHappen(shop);
  const check = await stop(shop);
  await fillIn(check, "Sent twice");
  const storage = "http://127.0.0.1:4690/**";
  await context.route(storage, (route) => route.abort());
  await submit(check);
  await expect(check.getByRole("alert")).toBeVisible();
  await expect(check.getByLabel("Title")).not.toBeEditable();
  await expectAccessible(check);
  await context.unroute(storage);
  await check.reload();
  await submit(check);
  const { report } = await arrived(check);
  expect(report.capture.assets).toMatchObject([{ state: "ready" }]);
  const { reports } = await read<{ reports: { untrusted: { title: string } }[] }>(
    `projects/${report.report.project_id}/reports`,
  );
  const same = reports.filter(({ untrusted }) => untrusted.title === "Sent twice");
  expect(same.length).toBe(1);
});

test("records a video of the tab, and sends it without its sound", async ({ context, shop }) => {
  const popup = await openPopup(shop);
  await popup.press("Add video");
  await popup.press("Record");
  await expect
    .poll(() => context.pages().some((page) => page.url().includes("video.html")))
    .toBe(true);
  const video = context.pages().find((page) => page.url().includes("video.html"))!;
  await expectAccessible(video);
  await video.getByRole("switch", { name: /voice/i }).click();
  await video.getByRole("button", { name: "Choose the tab" }).click();
  await expect(video.getByRole("button", { name: "Stop and check" })).toBeVisible();
  await expect.poll(() => badge(shop)).toBe("REC");
  await makeTheBugHappen(shop);
  await shop.waitForTimeout(1500);
  // Nobody allowed this site, so the video turns black here.
  await shop.getByRole("link", { name: "Help on another site" }).click();
  await expect(video.getByText("Paused on another site")).toBeVisible();
  await shop.waitForTimeout(1500);
  await video.getByRole("button", { name: "Stop and check" }).click();
  const check = await checkPage(context);
  expect(context.pages().filter((page) => page.url().includes("video.html"))).toEqual([]);
  const player = check.locator("video");
  await expect
    .poll(() => player.evaluate((one: HTMLVideoElement) => one.duration))
    .toBeGreaterThan(2);
  expect(await lightAt(player, 0.5)).toBeGreaterThan(200);
  expect(await lightAt(player, -0.3)).toBeLessThan(20);
  await expect(check.getByText("This looks like your whole screen")).toHaveCount(0);
  await check.getByRole("button", { name: "Remove only the sound" }).click();
  await fillIn(check);
  await submit(check);
  const { report } = await arrived(check);
  const asset = report.capture.assets.find(({ kind }) => kind === "video")!;
  expect(asset).toMatchObject({ state: "ready" });
  const file = await download(asset);
  expect(file.includes("A_OPUS")).toBe(false);
  expect(file.includes("V_VP")).toBe(true);
});
