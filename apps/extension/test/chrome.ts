// Chromium with the extension in it, and with a hand on the real popup.
import { fileURLToPath } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { type BrowserContext, test as base, chromium, expect, type Page } from "@playwright/test";
import { AUTH_EXTENSION_REDIRECTS, PORTS } from "../../../scripts/dev-env.ts";

const folder = fileURLToPath(new URL("../.output/chrome-mv3-test", import.meta.url));
const id = new URL(AUTH_EXTENSION_REDIRECTS.chrome).hostname.replace(".chromiumapp.org", "");
export const at = (page: string) => `chrome-extension://${id}/${page}`;
export const server = `localhost:${PORTS.extensionTest}`;
/** The title of the tab that the browser picks by itself when the video asks. */
export const SHOP = "Test shop";

export const test = base.extend<{ context: BrowserContext; settings: Page; shop: Page }>({
  // oxlint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      reducedMotion: "reduce",
      // People have a browser that slows the pages in the back, and so do we here.
      ignoreDefaultArgs: [
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
        // A page that someone leaves can sleep and come back.
        "--disable-back-forward-cache",
      ],
      args: [
        `--disable-extensions-except=${folder}`,
        `--load-extension=${folder}`,
        // For `Extensions.triggerAction`, which presses our button in the toolbar.
        "--enable-unsafe-extension-debugging",
        `--auto-select-tab-capture-source-by-title=${SHOP}`,
        "--use-fake-device-for-media-stream",
      ],
    });
    const devtools = await context.browser()!.newBrowserCDPSession();
    await devtools.send("Browser.grantPermissions", {
      origin: at(""),
      permissions: ["audioCapture", "displayCapture"],
    });
    await use(context);
    await context.close();
  },
  /** The page that opens by itself after the installation. */
  settings: async ({ context }, use) => {
    const find = () => context.pages().find((page) => page.url() === at("options.html"));
    await expect.poll(find).toBeTruthy();
    const page = find()!;
    await use(page);
  },
  /** The page to record, in a browser that is connected. */
  shop: async ({ context, settings }, use) => {
    await connect(settings, "Allow");
    await expect(settings.getByRole("button", { name: "Disconnect" })).toBeVisible();
    const page = await context.newPage();
    await page.goto(`http://${server}/shop`);
    await use(page);
  },
});

/** Types the address and gives an answer in the window that opens. */
export async function connect(
  page: Page,
  answer: "Allow" | "Don't allow",
  address = `http://${server}`,
) {
  await page.getByLabel("Address").fill(address);
  const opened = page.context().waitForEvent("page");
  await page.getByRole("button", { name: "Connect" }).click();
  await (await opened).getByRole("button", { name: answer, exact: true }).click();
}

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
}

export interface Popup {
  text: () => Promise<string>;
  /** Presses the button or the switch with this name, as a person would. */
  press: (name: string) => Promise<void>;
  picture: () => Promise<Buffer>;
}

/**
 * Presses our button in the toolbar while this page is in front. Playwright does
 * not see the popup, so this talks to it directly. Only the real popup gives the
 * extension the right to take a picture of the tab.
 */
export async function openPopup(page: Page): Promise<Popup> {
  await page.bringToFront();
  const devtools = await page.context().browser()!.newBrowserCDPSession();
  const tabs = await devtools.send("Target.getTargets", { filter: [{ type: "tab" }] });
  const tab = tabs.targetInfos.find((target) => target.url === page.url())!;
  await devtools.send("Extensions.triggerAction", { id, targetId: tab.targetId });
  const find = async () =>
    (await devtools.send("Target.getTargets")).targetInfos.find(
      (target) => target.url === at("popup.html"),
    )?.targetId;
  await expect.poll(find).toBeTruthy();
  const targetId = (await find())!;
  const { sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: false });
  const answers = new Map<number, (result: never) => void>();
  devtools.on("Target.receivedMessageFromTarget", ({ message }) => {
    const answer = JSON.parse(message);
    answers.get(answer.id)?.(answer.result as never);
  });
  let count = 0;
  const send = <T>(method: string, params: object = {}) =>
    new Promise<T>((resolve) => {
      count += 1;
      answers.set(count, resolve);
      const message = JSON.stringify({ id: count, method, params });
      void devtools.send("Target.sendMessageToTarget", { sessionId, message });
    });
  const run = async <T>(expression: string) =>
    (
      await send<{ result: { value: T } }>("Runtime.evaluate", {
        expression,
        returnByValue: true,
        userGesture: true,
      })
    ).result.value;
  const text = () => run<string>("document.body.innerText");
  return {
    text,
    async press(name) {
      const one = `[...document.querySelectorAll("button,label")].find((each) =>
        each.innerText.trim() === ${JSON.stringify(name)} && each.ariaDisabled !== "true")`;
      await expect.poll(() => run(`!!${one}`), { message: `no "${name}"` }).toBe(true);
      await run(`${one}.click()`);
    },
    async picture() {
      const { data } = await send<{ data: string }>("Page.captureScreenshot");
      return Buffer.from(data, "base64");
    },
  };
}

/** Waits for the page on which QA checks everything. */
export async function checkPage(context: BrowserContext): Promise<Page> {
  const find = () => context.pages().find((page) => page.url().startsWith(at("check.html")));
  await expect.poll(find, { timeout: 10_000 }).toBeTruthy();
  const page = find()!;
  await expect(page.getByRole("heading", { name: "Check your report" })).toBeVisible();
  return page;
}
