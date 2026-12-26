import { expect, type Locator, type Page } from "@playwright/test";
import { checkPage, expectAccessible, openPopup, server, test } from "./chrome.ts";
import { download, read, readReport, SECRETS } from "./reports.ts";
import { colorsOf, inShort } from "./video.ts";

async function makeTheBugHappen(shop: Page) {
  await shop.getByLabel("Email").fill("qa.person@example.test");
  await shop.getByLabel("Password").fill("hunter2hunter2");
  await shop.getByLabel("Country").focus();
  // Three changes are one step, because their number says which one it is.
  for (const key of ["ArrowDown", "ArrowUp", "ArrowDown"]) await shop.keyboard.press(key);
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

async function submitAndGetSteps(check: Page) {
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  await check.close();
  return steps.map(({ action }) => action);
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

const paintBlue = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.background = "#00f";
    document.body.style.cssText = "background: #00f; visibility: hidden";
    // Something has to move, or the browser gives only one picture of it.
    setInterval(() => {
      const { style } = document.documentElement;
      style.background = style.background === "rgb(0, 0, 255)" ? "#00e" : "#00f";
    }, 50);
    return Date.now();
  });

/** Until when the video is stored, on the clock of this machine. */
const storedUntil = (video: Page) =>
  video.evaluate(async () => {
    const open = indexedDB.open("bugmata-captures");
    await new Promise((resolve) => open.addEventListener("success", resolve));
    const saved = open.result.transaction(["live", "video"]);
    const live = saved.objectStore("live").get("current");
    const last = saved.objectStore("video").openCursor(null, "prev");
    await new Promise((resolve) => saved.addEventListener("complete", resolve));
    open.result.close();
    return live.result.videoInfo.startedAt + (last.result?.value.to ?? 0);
  });

test("a video keeps what QA did just before closing the tab", async ({ context, shop }) => {
  const popup = await openPopup(shop);
  await popup.press("Add video");
  await popup.press("Record");
  const find = (name: string) => context.pages().find((page) => page.url().includes(name));
  await expect.poll(() => find("video.html")).toBeTruthy();
  await find("video.html")!.getByRole("button", { name: "Choose the tab" }).click();
  await expect.poll(() => badge(shop)).toBe("REC");
  await shop.waitForTimeout(1500);
  await paintBlue(shop);
  await shop.waitForTimeout(600);
  await shop.close();
  const check = await checkPage(context);
  const player = check.locator("video");
  await expect
    .poll(() => player.evaluate((one: HTMLVideoElement) => one.duration))
    .toBeGreaterThan(1);
  expect(inShort(await player.evaluate(colorsOf))).toEqual(["light", "blue"]);
});

test("a video never shows a site that QA did not allow", async ({ context, shop }) => {
  const popup = await openPopup(shop);
  await popup.press("Add video");
  await popup.press("Record");
  const find = () => context.pages().find((page) => page.url().includes("video.html"));
  await expect.poll(find).toBeTruthy();
  const video = find()!;
  await video.evaluate(() => {
    const starts: number[] = Object.assign(globalThis, { starts: [] }).starts;
    const { start } = MediaRecorder.prototype;
    MediaRecorder.prototype.start = function (each) {
      starts.push(Date.now());
      start.call(this, each);
    };
  });
  await video.getByRole("button", { name: "Choose the tab" }).click();
  await expect.poll(() => badge(shop)).toBe("REC");
  const elsewhere = `http://${server.replace("localhost", "127.0.0.1")}/red`;
  const here = `http://${server}`;
  await shop.waitForTimeout(1000);
  // What happens just before QA leaves is often the bug.
  const blue = await paintBlue(shop);
  // Fast on an idle machine. A busy one only has to get there.
  await expect.poll(() => storedUntil(video)).toBeGreaterThan(blue + 500);
  await shop.goto(elsewhere);
  await shop.waitForTimeout(1000);
  // Slow to paint, so the other site stays in view for a while.
  await shop.goto(`${here}/slow`);
  await expect(shop.getByText("Here at last")).toBeVisible();
  await shop.waitForTimeout(2000);
  // Back again before anyone can react.
  await shop.goto(`${elsewhere}?${encodeURIComponent(`${here}/shop`)}`);
  await shop.waitForURL(`${here}/shop`);
  await shop.waitForTimeout(2500);
  await shop.goto(elsewhere);
  // This page paints late, and QA stays only for a moment.
  await shop.goto(`${here}/busy`);
  await expect(shop.getByText("Here at last")).toBeVisible();
  const painted = await shop.evaluate(async () => {
    for (;;) {
      const [first] = performance.getEntriesByName("first-contentful-paint");
      if (first) return performance.timeOrigin + first.startTime;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });
  const blueAgain = await paintBlue(shop);
  await expect.poll(() => storedUntil(video)).toBeGreaterThan(blueAgain + 500);
  // Until then a window or the screen can still show the other site. No test can record those.
  const starts = await video.evaluate(() => (globalThis as never as { starts: number[] }).starts);
  expect(starts.at(-1)).toBeGreaterThan(painted);
  await shop.goto(elsewhere);
  await shop.waitForTimeout(300);
  await video.getByRole("button", { name: "Stop and check" }).click();
  const check = await checkPage(context);
  const player = check.locator("video");
  await expect
    .poll(() => player.evaluate((one: HTMLVideoElement) => one.error?.message ?? one.duration))
    .toBeGreaterThan(6);
  expect(inShort(await player.evaluate(colorsOf)).join(" ")).toMatch(
    // On a busy machine Chrome can give an older picture of the same page once more, and
    // the page that comes last can be blue from its first picture on.
    /^light (light |blue )*blue black light black light black (light )?blue black$/,
  );
});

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
  const list = check.getByRole("list", { name: "Everything we recorded" });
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
  const picture = (await editor.locator("svg image").boundingBox())!;
  const spot = (x: number, y: number) =>
    [picture.x + picture.width * x, picture.y + picture.height * y] as const;
  await check.mouse.move(...spot(0.02, 0.02));
  await check.mouse.down();
  await check.mouse.move(...spot(0.2, 0.2), { steps: 4 });
  await check.mouse.move(...spot(0.4, 0.3));
  await check.mouse.up();
  const drawn = (await editor.getByRole("group", { name: /^Cover box 1/ }).boundingBox())!;
  expect(Math.abs(drawn.x - spot(0.02, 0.02)[0])).toBeLessThan(3);
  expect(Math.abs(drawn.x + drawn.width - spot(0.4, 0.3)[0])).toBeLessThan(3);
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

/** What the extension keeps of the recordings. */
const stored = (check: Page) =>
  check.evaluate(async () => {
    const { storage } = (
      globalThis as never as {
        chrome: { storage: { session: { get: (all: null) => Promise<Record<string, string>> } } };
      }
    ).chrome;
    const open = indexedDB.open("bugmata-captures");
    await new Promise((resolve) => open.addEventListener("success", resolve));
    const drafts = open.result.transaction("drafts").objectStore("drafts").getAll();
    await new Promise((resolve) => drafts.addEventListener("success", resolve));
    open.result.close();
    return {
      disk: JSON.stringify(drafts.result),
      memory: Object.values(await storage.session.get(null)),
    };
  });

test("sends a chosen option only when QA shows it", async ({ shop }) => {
  await shop.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<ul role="listbox" aria-label="Illness"><li role="option">Asthma</li></ul>
       <ul role="listbox" aria-label="Separator"><li role="option" id="comma">,</li></ul>
       <ul role="listbox" aria-label="Owner"><li role="option">rina@example.test</li></ul>`,
    );
  });
  await record(shop);
  await shop.getByLabel("Country").focus();
  for (const key of ["ArrowDown", "ArrowUp", "ArrowDown"]) await shop.keyboard.press(key);
  await shop.getByText("Asthma").click();
  await shop.locator("#comma").click();
  await shop.getByText("rina@example.test").click();
  const check = await stop(shop);
  // A secret is no option that anyone can show, and none of them is on the disk.
  const before = await stored(check);
  expect(before.memory.toSorted()).toEqual([",", "Asthma", "Peru"]);
  expect(before.disk).not.toMatch(/Asthma|Peru|rina/);

  const body = check.locator("body");
  await expect(body).not.toContainText(/Asthma|Peru|rina/);
  const names = check.locator("section", { hasText: "Names on what you clicked" });
  const country = names.getByRole("listitem").filter({ hasText: /Country|Name hidden/ });
  const list = check.getByRole("list", { name: "Everything we recorded" });
  await country.getByRole("button", { name: 'Show option chosen in "Country"' }).click();
  await expect(country).toContainText('Chose "Peru" in "Country"');
  await expect(list).toContainText('Chose "Peru" in "Country"');
  await expectAccessible(check);
  // Without the name of the dropdown, the option goes too.
  await country.getByRole("button", { name: 'Hide name "Country"' }).click();
  await expect(body).not.toContainText("Peru");
  await country.getByRole("button", { name: "Undo" }).click();
  // Both choices of QA are still there after the page is opened again.
  await check.reload();
  await expect(list).toContainText('Chose "Peru" in "Country"');
  await expect(names.getByRole("button", { name: "Show option" })).toHaveCount(2);

  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  const [first, ...others] = steps.filter(({ action }) => action === "select");
  expect(first).toMatchObject({ name: "Country", chosen: "Peru" });
  expect(first).not.toHaveProperty("value");
  expect(others.map(({ value, chosen }) => [value, chosen])).toEqual([
    ["[masked]", undefined],
    ["[masked]", undefined],
    ["[masked]", undefined],
  ]);
  expect(all).not.toMatch(/Asthma|rina/);
  expect((await stored(check)).memory).toEqual([]);
});

test("shows the options of a report that has to go out again", async ({ context, shop }) => {
  await record(shop);
  await shop.getByLabel("Country").focus();
  await shop.keyboard.press("ArrowDown");
  const check = await stop(shop);
  await fillIn(check);
  await check.getByRole("button", { name: "Show option" }).click();
  await context.route("http://127.0.0.1:4690/**", (route) => route.abort());
  await submit(check);
  await expect(check.getByRole("alert")).toBeVisible();
  await context.unroute("http://127.0.0.1:4690/**");
  // A new recording deletes the options of the one before.
  expect((await stored(check)).memory).toEqual(["Peru"]);
  await record(shop);
  expect((await stored(check)).memory).toEqual([]);
  await check.reload();
  const list = check.getByRole("list", { name: "Everything we recorded" });
  await expect(list).toContainText('Chose "Peru" in "Country"');
  await submit(check);
  const { steps } = await arrived(check);
  expect(steps.find(({ action }) => action === "select")).toMatchObject({ chosen: "Peru" });
});

test("pauses on a site that QA did not allow", async ({ shop }) => {
  await record(shop);
  await shop.getByRole("link", { name: "Help on another site" }).click();
  await expect.poll(() => badge(shop)).toBe("II");
  await shop.getByRole("button", { name: "Open Priya Raman" }).click();
  await expect.poll((await openPopup(shop)).text).toContain("Nothing is recorded here");
  // A frame of an allowed site is part of this page now, and this page is not allowed.
  await shop.goto(`http://${server.replace("localhost", "127.0.0.1")}/shop?frame`);
  await shop.frameLocator("[title=Shop]").getByRole("button", { name: "Open Priya" }).click();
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
  const list = check.getByRole("list", { name: "Everything we recorded" });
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
  // A busy browser can say that it is there while it still draws the picture before.
  await expect.poll(() => lightAt(player, -0.3)).toBeLessThan(20);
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

test("sends nothing by itself while QA can still change it", async ({ context, shop }) => {
  await record(shop);
  const check = await stop(shop);
  await fillIn(check);
  await context.setOffline(true);
  await submit(check);
  await expect(check.getByText("You're offline")).toBeVisible();
  await expect(check.getByLabel("Title")).not.toBeEditable();
  await expectAccessible(check);
  await check.getByRole("button", { name: "Change it before it goes out" }).click();
  await check.getByRole("button", { name: /on Screenshot 1/ }).click();
  await context.setOffline(false);
  await check.waitForTimeout(500);
  await check.getByRole("button", { name: "Cancel" }).click();
  await expect(check.getByRole("button", { name: "Submit" })).toBeVisible();

  await context.setOffline(true);
  await submit(check);
  await context.setOffline(false);
  await arrived(check);
});

test("keeps files that the server did not get in time", async ({ context, shop }) => {
  await record(shop);
  const check = await stop(shop);
  await fillIn(check, "Too late");
  const storage = "http://127.0.0.1:4690/**";
  await context.route(storage, (route) => route.abort());
  await submit(check);
  await expect(check.getByRole("alert")).toBeVisible();
  await context.unroute(storage);
  // What the server answers a day later.
  const reports = /\/projects\/[^/]+\/reports$/;
  await context.route(reports, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), uploads: [] } });
  });
  await submit(check);
  await expect(check.getByText("arrived without its pictures")).toBeVisible();
  await context.unroute(reports);
  await expect(check.getByLabel("Title")).toBeEditable();
  await check.getByRole("button", { name: "Delete this recording" }).click();
  await expect(check.getByRole("alertdialog")).toContainText("may already be on the server");
  await check.getByRole("button", { name: "Keep it" }).click();
  await submit(check);
  const { report } = await arrived(check);
  expect(report.capture.assets).toMatchObject([{ state: "ready" }]);
});

async function remove(check: Page) {
  await check.getByRole("button", { name: "Delete this recording" }).click();
  await check.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(check.getByRole("heading", { name: "Recording deleted" })).toBeVisible();
}

test("says after deleting whether a part may be on the server", async ({ context, shop }) => {
  await record(shop);
  const unsent = await stop(shop);
  await remove(unsent);
  await expect(unsent.getByText("Nothing was sent.")).toBeVisible();
  await unsent.close();

  await shop.bringToFront();
  await record(shop);
  const check = await stop(shop);
  await fillIn(check, "Half sent");
  await context.route("http://127.0.0.1:4690/**", (route) => route.abort());
  await submit(check);
  await expect(check.getByRole("alert")).toBeVisible();
  await remove(check);
  await expect(check.getByText("Part of it may already be on the server.")).toBeVisible();
  await expect(check.getByText("Nothing was sent")).toHaveCount(0);
});

test("remembers an earlier try when the server refuses the next one", async ({ context, shop }) => {
  await record(shop);
  const check = await stop(shop);
  await fillIn(check, "Refused later");
  const storage = "http://127.0.0.1:4690/**";
  await context.route(storage, (route) => route.abort());
  await submit(check);
  await expect(check.getByRole("alert")).toBeVisible();
  // What the server answers when somebody has deleted the report meanwhile.
  await context.route(/\/projects\/[^/]+\/reports$/, (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: "invalid_request", message: "Already used", fields: [] } },
    }),
  );
  await submit(check);
  await expect(check.getByLabel("Title")).toBeEditable();
  await remove(check);
  await expect(check.getByText("Part of it may already be on the server.")).toBeVisible();
});

test("opens a recording in one tab only", async ({ context, shop }) => {
  await record(shop);
  const check = await stop(shop);
  const second = await context.newPage();
  await second.goto(check.url());
  await expect(second.getByRole("heading", { name: "open in another tab" })).toBeVisible();
  await expectAccessible(second);
});

test("sees a page change through a hook that was there before", async ({ shop }) => {
  await shop.evaluate(() => {
    // One hook goes around the prototype, and the other one passes it.
    const original = history.pushState.bind(history);
    history.pushState = (...values) => original(...values);
    history.replaceState = (...values) => History.prototype.replaceState.apply(history, values);
  });
  await record(shop);
  await shop.evaluate(() => history.replaceState(null, "", "/shop/first"));
  await shop.evaluate(() => history.pushState(null, "", "/shop/later"));
  const check = await stop(shop);
  await expect(check.getByRole("list", { name: "Everything we recorded" })).toContainText(
    "Opened http://localhost:4603/shop/later",
  );
  await expect(check.getByRole("listitem").filter({ hasText: "/shop/later" })).toHaveCount(1);
});

test("changes nothing for the page, and a page cannot stop it", async ({ shop }) => {
  await record(shop);
  const calls = await shop.evaluate(() => {
    let count = 0;
    const original = History.prototype.pushState;
    History.prototype.pushState = function (...values) {
      count += 1;
      return original.apply(this, values);
    };
    history.pushState(null, "", "/shop?moved");
    History.prototype.pushState = original;
    for (const detail of [
      '{"type":"request","id":1,"method":"GET","url":"/x","headers":[null]}',
      '{"type":"log","kind":"log"}',
      "null",
      "{",
    ]) {
      window.dispatchEvent(new CustomEvent("bugmata:from-page", { detail }));
    }
    return count;
  });
  expect(calls).toBe(1);
  // The name of a cell also says what is in the field inside it.
  await shop.locator("#notify").click({ position: { x: 5, y: 10 } });
  // A dropdown that the page made itself. Nothing scrolls with this height.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await shop.locator("#place").focus();
  await shop.keyboard.press("ArrowDown");
  await shop.keyboard.press("ArrowDown");
  await shop.locator("#choice").click();
  await shop.locator("#notify").click({ position: { x: 5, y: 10 } });
  await shop.locator("#choice").press("Enter");
  await shop.locator("#notify").click({ position: { x: 5, y: 10 } });
  await shop.locator("#tick").click();
  // The checkbox still has the focus.
  await shop.keyboard.press("Escape");
  await shop.keyboard.press("ArrowDown");
  const check = await stop(shop);
  const list = check.getByRole("list", { name: "Everything we recorded" });
  await expect(list).toContainText("[masked] days");
  await expect(list).not.toContainText(/cell-[78]/);
  await expect(list).not.toContainText(/Lima|Cusco|Oslo|Quito|checkbox/);
  // Three choices, and the last arrow, which chose nothing.
  const town = list.getByRole("listitem").filter({ hasText: "Town [masked]" });
  await expect(town).toHaveCount(4);
  await expect(town.last()).toContainText("Pressed a key");
  expect(await shop.evaluate(() => Object.hasOwn(history, "pushState"))).toBe(false);
});

test("names a key that types nothing, and no other", async ({ shop }) => {
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await record(shop);
  const keys = (...names: string[]) =>
    names.reduce((before, name) => before.then(() => shop.keyboard.press(name)), Promise.resolve());
  await shop.locator("h1").click();
  await keys("PageDown", "q", "Control+Enter");
  await shop.getByLabel("Email").focus();
  await keys("a", "ArrowLeft", "ArrowDown", "b", "Backspace", "Escape", "Tab");
  // With suggestions, the arrows could tell which one was picked.
  await shop.locator("#digits").evaluate((field) => (field.ariaAutoComplete = "list"));
  await shop.locator("#digits").focus();
  await keys("5", "ArrowLeft", "End", "Escape");
  await shop.getByLabel("Password").focus();
  // This is the password now, where nothing may say how long it is.
  await keys("h", "u", "ArrowLeft", "Escape", "Shift+Tab");
  await shop.getByLabel("Password").evaluate((field) => field.setAttribute("type", "text"));
  await shop.getByLabel("Password").focus();
  await keys("n", "Escape");
  await shop.getByLabel("Code").focus();
  await keys("1", "2", "Escape");
  await shop.locator("#card").focus();
  await keys("4", "2", "Escape");
  await shop.locator("#day").focus();
  await keys("ArrowDown", "Escape");
  await shop.locator("#days").getByText("17").click();
  // A calendar that no field points to, and one that is used with the keyboard.
  await shop.locator(".calendar").getByText("18").click();
  await shop.locator(".calendar").getByText("19").focus();
  await keys("ArrowDown", "ArrowDown", "Escape", "Enter");
  // A year is a choice too. Buttons that only stand near a calendar are not.
  await shop.locator("#years").getByText("2027").click();
  await shop.getByRole("button", { name: "Choose date" }).click();
  await shop.getByRole("button", { name: "Next month" }).click();
  await shop.locator("#nights").focus();
  await keys("ArrowDown", "Tab");
  await shop.locator("#show").click();
  await shop.locator("#hidden-text").focus();
  await keys("4", "7", "1", "1", "Escape");
  await shop.locator("#year").focus();
  await keys("1", "9", "8", "7");
  await shop.getByRole("button", { name: "Refund 1" }).click();
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  expect(all).not.toMatch(/March|Mar 17|"(?:2027|1[789])"/);
  expect(
    steps.map(({ action, name, key, keystrokes }) =>
      [action, name, key, keystrokes].filter((each) => each !== undefined).join(" "),
    ),
  ).toEqual([
    "click Checkout",
    "key PageDown",
    "key",
    "key",
    "type Email 1",
    "key Email ArrowLeft",
    "key Email",
    "type Email 2",
    "key Email Escape",
    "key Email Tab",
    "type Digits 1",
    "key Digits",
    "key Digits Escape",
    "type Password",
    "type Code",
    "type Card number",
    "key Day",
    "key Day Escape",
    "select Day",
    "select",
    "key",
    "key Escape",
    "select",
    "select",
    "click Choose date, selected date is [masked]",
    "click Next month",
    "select Nights",
    "key Nights Tab",
    "click Show it",
    "type Word for the door",
    "type Year",
    "click Refund 1",
  ]);
});

test("records typing in an editor that handles the keys itself", async ({ shop }) => {
  await record(shop);
  const notes = shop.getByLabel("Notes");
  const agree = shop.getByLabel("I agree");
  await notes.click();
  await shop.keyboard.type("Rina Putri");
  await agree.check();
  await notes.press("Backspace");
  await agree.uncheck();
  // Copying changes nothing.
  for (const key of ["ControlOrMeta+a", "ControlOrMeta+c", "ArrowUp", "End", "ControlOrMeta+v"]) {
    await notes.press(key);
  }
  await agree.check();
  // Here the page only refuses the letters.
  await shop.getByLabel("Digits").focus();
  await shop.keyboard.type("ab");
  await agree.uncheck();
  await shop.keyboard.press("Tab");
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, logs, all } = await arrived(check);
  expect(
    steps
      .filter(({ action }) => action === "type" || action === "check")
      .map(({ action, name, keystrokes }) => [action, name, keystrokes].filter(Boolean).join(" ")),
  ).toEqual([
    "type Notes 10",
    "check I agree",
    "type Notes 1",
    "check I agree",
    "type Notes 1",
    "check I agree",
    "check I agree",
  ]);
  expect(steps.filter(({ name, key }) => name === "Notes" && key).map(({ key }) => key)).toEqual([
    "ArrowUp",
    "End",
  ]);
  expect(logs).toMatchObject([{ text: "draft: [masked]" }]);
  // What a key caused never comes before it.
  const deleted = steps.filter(({ action }) => action === "type")[1]!;
  expect(deleted.t_ms).toBeLessThanOrEqual(logs[0]!.t_ms);
  expect(all).not.toContain("Rina");
});

test("puts a scroll right after a letter behind the letter", async ({ shop }) => {
  await shop.setViewportSize({ width: 1000, height: 300 });
  await record(shop);
  const notes = shop.getByLabel("Notes");
  await notes.click();
  // The page scrolls before the recorder has seen what the editor made of the letter.
  await notes.evaluate((element) =>
    element.addEventListener("beforeinput", (event) => {
      if ((event as InputEvent).data === "!") requestAnimationFrame(() => scrollBy(0, -40));
    }),
  );
  await shop.keyboard.type("Rina!");
  await shop.waitForTimeout(200);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  const from = steps.findIndex(({ action }) => action === "type");
  expect(steps.slice(from).map(({ action, keystrokes }) => [action, keystrokes])).toEqual([
    ["type", 5],
    ["scroll", undefined],
  ]);
  expect(steps[from]!.t_ms).toBeLessThanOrEqual(steps[from + 1]!.t_ms);
  expect(all).not.toContain("Rina");
});

test("puts a scroll before a late input event behind the letter", async ({ shop }) => {
  await shop.setViewportSize({ width: 1000, height: 300 });
  await record(shop);
  const field = shop.getByLabel("Tags");
  await field.click();
  // The browser reports the letter only after the page has scrolled.
  await field.evaluate((element) =>
    element.addEventListener("keydown", (event) => {
      if ((event as KeyboardEvent).key !== "x") return;
      event.preventDefault();
      requestAnimationFrame(() => scrollBy(0, -40));
      setTimeout(() => document.execCommand("insertText", false, "x"), 35);
    }),
  );
  await shop.keyboard.press("x");
  await shop.waitForTimeout(200);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  const moves = steps.map(({ action }) => action).filter((a) => a === "type" || a === "scroll");
  expect(moves.slice(-2)).toEqual(["type", "scroll"]);
});

test("names no text of an editor that redraws what was scrolled", async ({ shop }) => {
  await record(shop);
  await shop.evaluate(() => {
    const editor = document.createElement("div");
    editor.contentEditable = "true";
    editor.setAttribute("role", "textbox");
    editor.setAttribute("aria-label", "Rich text");
    editor.innerHTML =
      '<div id="line" tabindex="0" style="width:80px;overflow:auto;white-space:pre">patient Rina Hartono, room 12</div><p>Second line</p>';
    document.body.prepend(editor);
    editor.addEventListener("beforeinput", (event) => {
      event.preventDefault();
      const line = editor.querySelector("#line")!;
      requestAnimationFrame(() => line.scrollBy(30, 0));
      setTimeout(() => line.replaceWith(line.cloneNode(true)), 30);
    });
  });
  await shop.locator("#line").click();
  await shop.keyboard.press("!");
  await shop.waitForTimeout(200);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  expect(steps.map(({ action }) => action)).toContain("scroll");
  expect(all).not.toContain("Hartono");
});

test("hides a new text in the name of what scrolls with it", async ({ shop }) => {
  await record(shop);
  await shop.evaluate(() => {
    const line = "Preview of a rather long line here";
    const box = "width:80px;overflow:auto;white-space:pre";
    document.body.insertAdjacentHTML(
      "afterbegin",
      `<div contenteditable role="textbox" aria-label="Rich text"></div><div id="copy" style="${box}">${line}</div>`,
    );
    const editor = document.querySelector("[aria-label='Rich text']")!;
    const copy = document.querySelector("#copy")!;
    // One key puts in a whole text, and the page shows it in two places.
    editor.addEventListener("beforeinput", (event) => {
      event.preventDefault();
      editor.textContent = "patient Rina Hartono";
      copy.textContent = "Copy: patient Rina Hartono";
      requestAnimationFrame(() => copy.scrollBy(30, 0));
    });
  });
  await shop.getByLabel("Rich text").click();
  await shop.keyboard.press("!");
  await shop.waitForTimeout(200);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  expect(steps.at(-1)).toMatchObject({ action: "scroll", name: "Copy: [masked]" });
  expect(all).not.toContain("Hartono");
});

test("does not say empty when the page fills a field after a scroll", async ({ shop }) => {
  await shop.setViewportSize({ width: 1000, height: 300 });
  await record(shop);
  const field = shop.getByLabel("Tags");
  await field.evaluate((element: HTMLInputElement) => {
    element.value = "5";
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Backspace") return;
      event.preventDefault();
      requestAnimationFrame(() => scrollBy(0, -40));
      setTimeout(() => document.execCommand("delete"), 35);
    });
    element.addEventListener("input", () => (element.value ||= "0"));
  });
  await field.click();
  await shop.keyboard.press("End");
  await shop.keyboard.press("Backspace");
  await shop.waitForTimeout(300);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  expect(steps.slice(-2).map(({ action }) => action)).toEqual(["type", "scroll"]);
  expect(steps.at(-2)).not.toHaveProperty("left_empty");
});

test("hides a text that is gone from its field, and names the editor", async ({ shop }) => {
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await record(shop);
  await shop.getByLabel("Tags").focus();
  const saved = shop.waitForEvent("console", (message) => message.text().startsWith("saved"));
  await shop.keyboard.type("Rina Putri,");
  await saved;
  await shop.getByLabel("Area").focus();
  await shop.keyboard.type("SW1A1AA");
  await shop.getByLabel("Stuck").focus();
  await shop.keyboard.type("abc");
  await shop.keyboard.press("ControlOrMeta+b");
  // Cut and paste happen on the link, and the editor is around it.
  const notes = shop.getByLabel("Notes");
  await notes.evaluate((editor) => {
    editor.innerHTML = 'hi <a href="#">Budi</a> yo';
    editor.addEventListener("cut", (event) => {
      event.preventDefault();
      getSelection()!.deleteFromDocument();
    });
  });
  await notes.focus();
  await notes.evaluate((editor) => {
    const text = editor.querySelector("a")!.firstChild!;
    getSelection()!.setBaseAndExtent(text, 1, text, 3);
  });
  await shop.keyboard.press("ControlOrMeta+x");
  await shop.waitForTimeout(100);
  await shop.keyboard.press("Backspace");
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, logs, all } = await arrived(check);
  expect(
    steps
      .filter(({ action }) => action === "type")
      .map(({ name, keystrokes }) => `${name} ${keystrokes}`),
  ).toEqual(["Tags 11", "Area 7", "Stuck 3", "Notes 2"]);
  expect(logs.map(({ text }) => text)).toEqual([
    "tag: [masked]",
    "saved: [masked]",
    "tidied",
    "area: [masked]",
    "draft: [masked]",
  ]);
  expect(all).not.toMatch(/Rina|Budi|"Bi"/);
});

test("loses no step when the browser stops our background", async ({ context, settings, shop }) => {
  const devtools = await context.newCDPSession(settings);
  await devtools.send("ServiceWorker.enable");
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await shop.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div role="listbox" tabindex="0" aria-label="City" aria-activedescendant="oslo">
        <div role="option" id="oslo">Oslo</div><div role="option">Lima</div></div>`,
    );
  });
  await record(shop);
  let clicks = 0;
  for (let round = 0; round < 12; round++) {
    // One message or several, so that the browser stops us in the middle of them.
    const count = round % 2 ? 1 : 5;
    clicks += count;
    const clicked = shop.mouse.click(300, 5).then(async () => {
      for (let more = 1; more < count; more++) await shop.mouse.click(300 + more, 5);
    });
    await shop.waitForTimeout(round * 2);
    await devtools.send("ServiceWorker.stopAllWorkers");
    await clicked;
    await shop.waitForTimeout(100);
  }
  // The choice takes the place of the key before it, and must not lose it again.
  const choices = 6;
  for (let round = 0; round < choices; round++) {
    await shop.getByLabel("City").focus();
    const chosen = Promise.all(["ArrowDown", "Enter"].map((key) => shop.keyboard.press(key)));
    await shop.waitForTimeout(20 + round * 3);
    await devtools.send("ServiceWorker.stopAllWorkers");
    await chosen;
    await shop.waitForTimeout(400);
  }
  expect(await submitAndGetSteps(await stop(shop))).toEqual([
    ...Array(clicks).fill("click"),
    ...Array(choices).fill("select"),
  ]);
});

test("a page that slept stays in its own recording", async ({ shop }) => {
  const other = `http://${server}/shop?other`;
  const clickAndLeave = async () => {
    await shop.mouse.click(300, 5);
    await shop.evaluate((url) => location.assign(url), other);
    await shop.waitForURL(other);
  };
  const first = shop.url();
  // A page that wakes up does not load again.
  const goBack = async () => {
    await shop.evaluate(() => history.back());
    await expect.poll(() => shop.url()).toBe(first);
    expect(await shop.evaluate(() => "isSame" in window)).toBe(true);
  };
  await shop.evaluate(() => {
    Object.assign(window, {
      isSame: true,
      // A request that gets its answer at the moment when the page wakes up.
      fetch: () =>
        new Promise((resolve) => {
          addEventListener("pageshow", () => resolve(new Response("")), { once: true });
        }),
    });
  });
  await record(shop);
  await clickAndLeave();
  await goBack();
  expect(await submitAndGetSteps(await stop(shop))).toEqual(["click", "navigate", "navigate"]);

  // The script has left the page, so the next recording has a new one.
  await record(shop);
  await shop.evaluate(() => void fetch("/from-before"));
  await clickAndLeave();
  // This recording ends while the first page sleeps.
  expect(await submitAndGetSteps(await stop(shop))).toEqual(["click", "navigate"]);
  await record(shop);
  await goBack();
  await shop.mouse.click(300, 5);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, requests } = await arrived(check);
  expect(steps.map(({ action }) => action)).toEqual(["navigate", "click"]);
  expect(requests).toEqual([]);
});

test("a busy frame is part of a recording that starts right after another", async ({ shop }) => {
  await shop.goto(`${shop.url()}?frame`);
  const frame = shop.frameLocator("[title=Shop]");
  await frame.locator("body").evaluate(() => void setInterval(() => console.log("busy"), 5));
  await record(shop);
  await (await stop(shop)).close();
  await record(shop);
  await frame.getByRole("button", { name: "Open Priya" }).click();
  const steps = await submitAndGetSteps(await stop(shop));
  expect(steps).toEqual(["click"]);
});

test("says that a person left a field empty, and not that the page did", async ({ shop }) => {
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await shop.locator("#area").evaluate((field) => {
    const copy = (label: string, attributes: Record<string, string>) => {
      const input = document.createElement("input");
      input.setAttribute("aria-label", label);
      for (const [name, value] of Object.entries(attributes)) input.setAttribute(name, value);
      field.after(input);
    };
    copy("Suggested", { "aria-autocomplete": "list" });
    copy("Picker", { "aria-haspopup": "dialog" });
    copy("Combo", { role: "combobox" });
    copy("Spaces", {});
    // It closes its list of suggestions when the text is gone.
    const closing = document.createElement("div");
    closing.contentEditable = "true";
    closing.setAttribute("role", "textbox");
    closing.setAttribute("aria-label", "Closing");
    closing.setAttribute("aria-expanded", "true");
    closing.textContent = "x";
    closing.addEventListener("beforeinput", (event) => {
      event.preventDefault();
      closing.textContent = "";
      closing.removeAttribute("aria-expanded");
    });
    field.closest("label")!.after(closing);
    // An editor that takes the keys through a small field and keeps its text elsewhere.
    const keys = document.createElement("textarea");
    keys.setAttribute("aria-label", "Keys");
    keys.addEventListener("keydown", (event) => {
      if (event.key !== "Backspace") return;
      event.preventDefault();
      keys.value = "";
    });
    // For a cut, it puts the selected part there and the browser cuts that.
    const cut = document.createElement("textarea");
    cut.setAttribute("aria-label", "Cut");
    cut.addEventListener("cut", () => {
      cut.value = "a word";
      cut.select();
    });
    const command = document.createElement("input");
    command.setAttribute("aria-label", "Command");
    command.addEventListener("keydown", (event) => {
      if (event.key !== "h") return;
      event.preventDefault();
      command.select();
      document.execCommand("delete");
    });
    const zero = document.createElement("input");
    zero.setAttribute("aria-label", "Zero");
    zero.addEventListener("input", () => (zero.value ||= "0"));
    document.body.append(keys, cut, command, zero);
  });
  await record(shop);
  const use = async (label: string, ...keys: string[]) => {
    await shop.getByLabel(label, { exact: true }).focus();
    for (const key of keys) await shop.keyboard.press(key);
    // An editor that handles its keys is read a moment later.
    await shop.waitForTimeout(80);
  };
  const clear = ["a", "b", "ControlOrMeta+a", "Backspace"];
  await use("Email", "a", "b", "ControlOrMeta+a", "ControlOrMeta+x");
  await use("Digits", "1", "2", "Backspace", "Backspace");
  // The text comes back, so the field is not empty.
  await use("Area", ...clear, "c");
  await use("Tags", "a", "b", ",");
  await shop.getByLabel("Notes").evaluate((notes) => (notes.textContent = "x"));
  // One key too many changes nothing.
  await use("Notes", "Backspace");
  await use("Notes", "Backspace", "Backspace");
  await use("Closing", "Backspace");
  await use("Spaces", ...clear, "Space");
  await use("Keys", "a", "b", "Backspace");
  await use("Cut", "a", "ControlOrMeta+a", "ControlOrMeta+x");
  await use("Command", "a", "h");
  await use("Zero", "5", "Backspace");
  await use("Stuck", "a", "Backspace");
  for (const label of ["Password", "Code", "Card number", "Suggested", "Picker", "Combo"])
    await use(label, ...clear);
  const check = await stop(shop);
  await expect(check.getByText('Typed in "Email" and left it empty').first()).toBeVisible();
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  const typed = steps.filter(({ action }) => action === "type");
  expect(new Set(typed.map(({ name }) => name)).size).toBe(18);
  expect(typed.filter((step) => step.left_empty).map(({ name }) => name)).toEqual([
    "Email",
    "Digits",
    "Notes",
  ]);
});

test("says once that keys were used where they could give a choice away", async ({ shop }) => {
  await record(shop);
  // Each arrow also scrolls the list, moves the page and puts the choice into the field.
  await shop.getByLabel("Digits").evaluate((field: HTMLInputElement) => {
    field.setAttribute("role", "combobox");
    let at = 0;
    field.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      at += 1;
      field.select();
      document.execCommand("insertText", false, `choice ${at}`);
      history.replaceState(null, "", `/shop/${at}`);
      window.scrollTo(0, at * 40);
    });
  });
  await shop.getByLabel("Digits").focus();
  for (let press = 0; press < 4; press++) {
    await shop.keyboard.press("ArrowDown");
    await shop.waitForTimeout(100);
  }
  await shop.keyboard.press("Tab");
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  const inField = steps.filter(({ name }) => name === "Digits");
  expect(inField.filter(({ action, key }) => action === "key" && !key)).toHaveLength(1);
  expect(inField.at(-1)).toMatchObject({ action: "key", key: "Tab" });
  expect(inField.some(({ keystrokes }) => keystrokes !== undefined)).toBe(false);
});

test("does not count the keys when the page draws a new control for each", async ({ shop }) => {
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  await shop.evaluate(() => {
    // Days that are buttons, in a month that is drawn again with every key.
    const month = document.createElement("div");
    month.id = "month";
    document.body.prepend(month);
    let at = 14;
    const draw = () => {
      const days = Array.from({ length: 31 }, (_, day) => `<button>${day + 1}</button>`);
      month.innerHTML = `<div role="grid">${days.join("")}</div>`;
      month.querySelectorAll("button")[at]!.focus();
    };
    month.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight") return;
      at += 1;
      draw();
    });
    // A list inside a component, which its options cannot reach.
    const list = document.createElement("div");
    list.id = "component";
    list.innerHTML = ["Flu", "Gout", "Mumps", "Rabies"]
      .map((name) => `<div role="option" tabindex="0">${name}</div>`)
      .join("");
    list.attachShadow({ mode: "open" }).innerHTML = '<div role="listbox"><slot></slot></div>';
    list.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown")
        ((event.target as Element).nextElementSibling as HTMLElement).focus();
    });
    document.body.prepend(list);
    const plans = document.createElement("div");
    plans.innerHTML = ["Basic", "Team"]
      .map((name) => `<div role="radio" tabindex="0">${name}</div>`)
      .join("");
    plans.addEventListener("keydown", () => (plans.lastElementChild as HTMLElement).focus());
    document.body.prepend(plans);
    draw();
  });
  await record(shop);
  const press = async (key: string, times: number) => {
    for (let at = 0; at < times; at++) {
      await shop.keyboard.press(key);
      // As slow as a person, so that the choice comes long after the first key.
      await shop.waitForTimeout(150);
    }
  };
  await shop.locator("#month button").nth(14).focus();
  await press("ArrowRight", 3);
  await press("Enter", 1);
  await shop.locator("#component [role=option]").first().focus();
  await press("ArrowDown", 3);
  await press("Tab", 1);
  // A choice with the mouse says nothing about the keys that another control got.
  await shop.locator("#component [role=option]").first().focus();
  await press("ArrowDown", 1);
  await shop.locator("#month button").nth(3).click();
  // The names of radio buttons are in a report, so each one has its step.
  await shop.getByRole("radio", { name: "Basic" }).focus();
  await press("ArrowDown", 1);
  await press("Space", 1);
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps, all } = await arrived(check);
  expect(
    steps.map(({ action, name, key }) => [action, name, key].filter(Boolean).join(" ")),
  ).toEqual(["select", "key", "key Tab", "key", "select", "key Basic", "key Team"]);
  expect(all).not.toMatch(/Gout|Mumps|Rabies/);
});

const many = (count: number, make: (at: number) => string) =>
  Array.from({ length: count }, (_, at) => make(at + 1)).join("");

test("hides what someone picked in a calendar, and nothing in a list", async ({ shop }) => {
  // Nothing scrolls then.
  await shop.setViewportSize({ width: 1000, height: 3000 });
  // Each has what to click, and the steps that it makes.
  const places: [html: string, click: string, step: string][] = [
    [
      many(12, (at) => `<a href="#"><b>Film ${at}</b> <i>${1980 + at}</i></a>`),
      "a",
      "click Film 1 1981",
    ],
    [
      `<table>${many(12, (at) => `<tr><td>Car ${at}</td><td>${1980 + at}</td></tr>`)}</table>`,
      "td",
      "click Car 1",
    ],
    [many(40, (at) => `<button type="button">${at}</button>`), "button", "click 1"],
    [`<div><div role="slider" tabindex="0" aria-label="Pain"></div>Bar</div>`, "div", "click Bar"],
    // September has weeks with numbers above 31.
    [
      `<table>${many(5, (week) => `<tr><td>${35 + week}</td>${many(7, (day) => (week * 7 + day - 7 > 30 ? "" : `<td>${week * 7 + day - 7}</td>`))}</tr>`)}</table>`,
      "td:nth-child(3)",
      "select",
    ],
    [many(31, (at) => `<span><b>${at}</b> <i>${100 + at}</i></span> `), "i", "select"],
    // A note on each day, such as in a calendar for bookings.
    [
      `<button type="button">Mar</button><button type="button">2026</button><div><div>${many(31, (at) => `<span><b>${at}</b> <i>Full</i></span> `)}</div></div>`,
      "i",
      "select",
    ],
    // The picture sticks out of its link.
    [
      `<a href="#"><img alt="Shoes" width="200" height="200" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>" /></a>`,
      "img",
      "click Shoes",
    ],
    [
      `<div><b>\u{1F5D3}\uFE0F जनवरी 2026 \u25B6\uFE0F</b><div>${many(31, (at) => `<span><b>${at}</b> <i>Full</i></span> `)}</div></div>`,
      "i",
      "select",
    ],
    // The label passes the click on a day or an option on to its field.
    [
      `<label>Birth <input aria-label="Birth" /><i>${many(31, (at) => `<span>${at}.</span> `)}</i></label>`,
      "span",
      "click Birth",
    ],
    [
      `<label>Illness <input /><i role="listbox"><i role="option">Flu</i></i></label>`,
      "[role=option]",
      "select, click Illness",
    ],
    [`<label><b>Count</b> <input type="number" /></label>`, "b", "click Count"],
    [many(12, (at) => `<button type="button">${2020 + at}</button>`), "button", "select"],
  ];
  await shop.evaluate(
    (all) => {
      document.documentElement.lang = "hi";
      document.body.innerHTML = all
        .map((html, at) => `<div id="place${at}">${html}</div>`)
        .join("");
    },
    places.map(([html]) => html),
  );
  await record(shop);
  for (const [at, [, click]] of places.entries()) {
    await shop.locator(`#place${at} ${click}`).first().click();
  }
  const check = await stop(shop);
  await fillIn(check);
  await submit(check);
  const { steps } = await arrived(check);
  const made = steps.filter(({ action }) => action !== "navigate");
  expect(made.map(({ action, name }) => [action, name].filter(Boolean).join(" "))).toEqual(
    places.flatMap(([, , step]) => step.split(", ")),
  );
  expect(made.map(({ at }) => at !== undefined)).toEqual([
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    true,
    false,
    false,
    false,
    false,
    true,
    false,
  ]);
});

test("stops even when the last screenshot cannot be saved", async ({ context, shop }) => {
  await record(shop);
  await shop.getByLabel("I agree").check();
  await context.serviceWorkers()[0]!.evaluate(() => {
    globalThis.createImageBitmap = () => Promise.reject(new Error("The disk is full"));
  });
  const check = await stop(shop);
  await expect(check.getByText("No screenshot here")).toBeVisible();
  expect(await badge(shop)).toBe("");
});
