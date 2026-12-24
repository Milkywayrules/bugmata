import { fileURLToPath } from "node:url";
import { type BrowserContext, chromium } from "@playwright/test";
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import * as chrome from "../../extension/test/chrome.ts";
import * as firefox from "../../extension/test/firefox.ts";
import { type BrowserName, button, type Extension } from "./browsers.ts";
import type { Person } from "./product.ts";

export type Words = { title: string; expected: string; actual: string };

/** How a bug gets from the browser into a report. */
export type Recorder = {
  extension: Extension;
  connect(driver: WebDriver, person: Person): Promise<void>;
  /** Presses Start while the page under test is open. */
  start(driver: WebDriver): Promise<void>;
  /** Fills in the form, checks the preview and presses Submit. Returns the report's id. */
  submit(driver: WebDriver, words: Words): Promise<string>;
};

const built = (path: string) =>
  fileURLToPath(new URL(`../../extension/.output/${path}`, import.meta.url));

/** The recorder in our extension, used as a person would. */
export const recorderFor = (browser: BrowserName) =>
  browser === "chrome" ? inChrome() : inFirefox();

function inChrome(): Recorder {
  // chromedriver does not show the pages of an extension, so Playwright sits beside it.
  let context: BrowserContext;
  let popup: chrome.Popup;
  const badge = () =>
    context.serviceWorkers()[0]!.evaluate("chrome.action.getBadgeText({})") as Promise<string>;
  const openPopup = async (driver: WebDriver) => {
    const url = await driver.getCurrentUrl();
    popup = await chrome.openPopup(context.pages().find((page) => page.url() === url)!);
  };
  return {
    extension: { path: built("chrome-mv3-test") },
    async connect(driver, { server }) {
      const { debuggerAddress } = (await driver.getCapabilities()).get("goog:chromeOptions");
      const browser = await chromium.connectOverCDP(`http://${debuggerAddress}`);
      context = browser.contexts()[0]!;
      const find = () => context.pages().find((page) => page.url() === chrome.at("options.html"));
      await driver.wait(find, 10_000, "the settings did not open");
      const settings = find()!;
      await chrome.connect(settings, "Allow", server);
      await settings.getByRole("button", { name: "Disconnect" }).waitFor();
    },
    async start(driver) {
      await openPopup(driver);
      await popup.press("Record");
      await driver.wait(async () => (await badge()) === "REC", 10_000, "it does not record");
    },
    async submit(driver, words) {
      await openPopup(driver);
      await popup.press("Stop and check");
      const page = await chrome.checkPage(context);
      await page.locator("#title").fill(words.title);
      await page.locator("#expected").fill(words.expected);
      await page.locator("#actual").fill(words.actual);
      await page.getByRole("button", { name: "Submit" }).click();
      const link = page.getByRole("link", { name: "Open the report" });
      const id = idIn(await link.getAttribute("href", { timeout: 15_000 }));
      await page.close();
      return id;
    },
  };
}

async function waitForBadge(driver: WebDriver, text: string) {
  const isThere = async () => (await firefox.badge(driver)) === text;
  if (await driver.wait(isThere, 20_000).catch(() => false)) return;
  const [badge, popup] = [await firefox.badge(driver), await firefox.popupText(driver)];
  throw new Error(`The badge is "${badge}" and not "${text}". The popup says: ${popup}`);
}

function inFirefox(): Recorder {
  return {
    extension: { path: built("firefox-test.zip") },
    async connect(driver, { server }) {
      const own = await driver.getWindowHandle();
      await firefox.goToTab(driver, "/options.html");
      const settings = await driver.getWindowHandle();
      await (await firefox.find(driver, By.id("server"))).sendKeys(server);
      const before = await driver.getAllWindowHandles();
      await driver.findElement(button("Connect")).click();
      const find = async () =>
        (await driver.getAllWindowHandles()).find((handle) => !before.includes(handle));
      await driver.wait(find, 10_000, "the sign-in window did not open");
      await driver.switchTo().window((await find())!);
      await (await firefox.find(driver, button("Allow"))).click();
      await driver.switchTo().window(settings);
      await firefox.find(driver, button("Disconnect"));
      await driver.switchTo().window(own);
    },
    async start(driver) {
      await firefox.openPopup(driver);
      await firefox.pressInPopup(driver, "Record");
      await waitForBadge(driver, "REC");
    },
    async submit(driver, words) {
      const own = await driver.getWindowHandle();
      await firefox.openPopup(driver);
      await firefox.pressInPopup(driver, "Stop and check");
      // The last screenshot needs the tab in front, and WebDriver goes through all tabs.
      await waitForBadge(driver, "");
      await firefox.goToTab(driver, "/check.html");
      await (await firefox.find(driver, By.id("title"))).sendKeys(words.title);
      await driver.findElement(By.id("expected")).sendKeys(words.expected);
      await driver.findElement(By.id("actual")).sendKeys(words.actual, Key.TAB);
      await driver.findElement(button("Submit")).click();
      const link = await driver.wait(
        until.elementLocated(By.linkText("Open the report")),
        15_000,
        "the report did not arrive",
      );
      const id = idIn(await link.getAttribute("href"));
      await driver.close();
      await driver.switchTo().window(own);
      return id;
    },
  };
}

const idIn = (address: string | null) => new URL(address!).pathname.split("/").at(-1)!;
