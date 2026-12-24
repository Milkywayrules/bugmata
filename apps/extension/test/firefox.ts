// Playwright cannot load an extension in Firefox, so this uses Selenium with a
// Firefox in Docker. The image is fixed by its digest.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { Builder, By, until, type WebDriver } from "selenium-webdriver";
import { type Driver, Options } from "selenium-webdriver/firefox.js";
import { FIREFOX_ID } from "../ids.ts";

const IMAGE =
  "selenium/standalone-firefox@sha256:d421ca0bd99ec42f00a11bbf0a440b5427a1a1a912ab976c5f102c07453d04a6";
const PORT = 4605;
const zip = fileURLToPath(new URL("../.output/firefox-test.zip", import.meta.url));

export const button = (name: string) => By.xpath(`//button[normalize-space()="${name}"]`);

export interface Firefox {
  driver: WebDriver;
  close: () => Promise<void>;
}

export async function openFirefox(more: string[] = []): Promise<Firefox> {
  // A video needs a screen, so there is one that nobody sees. Without
  // --allow-system-access, WebDriver may not touch the pages of an extension.
  // It says when it is ready, because a Firefox that starts before it stops at once.
  const screen = "exec 3< <(Xvfb :9 -screen 0 1280x900x24 -displayfd 1); read -r <&3";
  const start = `${screen}; DISPLAY=:9 exec geckodriver --allow-system-access --host=127.0.0.1 --port=${PORT}`;
  const run = "run --detach --rm --init --network=host --shm-size=1g --entrypoint=bash";
  const container = execFileSync("docker", [...run.split(" "), ...more, IMAGE, "-c", start], {
    encoding: "utf8",
  }).trim();
  const stop = () => execFileSync("docker", ["stop", "--time=2", container], { stdio: "ignore" });
  try {
    await expect
      .poll(
        () =>
          fetch(`http://127.0.0.1:${PORT}/status`)
            .then((answer) => answer.json())
            .then((status) => status.value.ready)
            .catch(() => false),
        { timeout: 60_000 },
      )
      .toBe(true);
    const options = new Options();
    // Shares the first screen without a question. No test can answer that one.
    options.setPreference("media.navigator.permission.disabled", true);
    const driver = await new Builder()
      .usingServer(`http://127.0.0.1:${PORT}`)
      .forBrowser("firefox")
      .setFirefoxOptions(options)
      .build();
    await (driver as Driver).installAddon(zip, true);
    return {
      driver,
      close: async () => {
        await driver.quit().catch(() => {});
        stop();
      },
    };
  } catch (error) {
    stop();
    throw error;
  }
}

/** Goes to the tab with this address. The extension opens its tabs by itself. */
export async function goToTab(driver: WebDriver, address: string): Promise<void> {
  await driver.wait(
    async () => {
      for (const handle of await driver.getAllWindowHandles()) {
        await driver.switchTo().window(handle);
        if ((await driver.getCurrentUrl()).includes(address)) return true;
      }
      return false;
    },
    15_000,
    `no tab with ${address}`,
  );
}

/** Runs code as the browser itself, which can see the toolbar and the popup. */
async function asBrowser<T>(driver: WebDriver, code: string, ...values: unknown[]): Promise<T> {
  await (driver as Driver).setContext("chrome" as never);
  try {
    const answer = await driver.executeAsyncScript<{ value?: T; error?: string }>(
      `const values = [...arguments], done = values.pop();
       (async () => { ${code} })().then((value) => done({ value }), (error) => done({ error: String(error) }));`,
      ...values,
    );
    if (answer.error) throw new Error(answer.error);
    return answer.value as T;
  } finally {
    await (driver as Driver).setContext("content" as never);
  }
}

const POPUP = `document.querySelector("browser.webextension-popup-browser")`;

const isOpen = (driver: WebDriver) => asBrowser<boolean>(driver, `return !!${POPUP}`);

/** Presses our button in the toolbar, as a person would. */
export async function openPopup(driver: WebDriver): Promise<void> {
  // The one before can still be closing, and Firefox opens no second one.
  await driver.wait(async () => !(await isOpen(driver)), 10_000, "the last popup is still open");
  await asBrowser(
    driver,
    `const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
     const extension = ExtensionParent.GlobalManager.getExtension(values[0]);
     const ours = extension.apiManager.global.browserActionFor(extension);
     extension.tabManager.addActiveTabPermission(gBrowser.selectedTab);
     await ours.openPopup(window, false);`,
    FIREFOX_ID,
  );
}

/** The text of the popup, or null when it is closed. With a name, it presses that button first, unless it is still disabled. */
const inPopup = (driver: WebDriver, press = "") =>
  asBrowser<{ text: string; pressed: boolean } | null>(
    driver,
    `const popup = ${POPUP};
     if (!popup) return null;
     const script = (name) => {
       const { document } = content;
       const one = name && [...document.querySelectorAll("button,label")].find((each) => each.innerText.trim() === name && each.ariaDisabled !== "true");
       const text = document.body?.innerText ?? "";
       let pressed = false;
       if (one) {
         one.addEventListener("click", () => { pressed = true; }, { capture: true, once: true });
         // Real presses, because the browser asks for a permission only after one.
         const { left, top, width, height } = one.getBoundingClientRect();
         for (const type of ["mousedown", "mouseup"]) {
           content.synthesizeMouseEvent(type, left + width / 2, top + height / 2, { button: 0, clickCount: 1 }, {});
         }
       }
       // A press right after the popup opens sometimes never reaches the button.
       sendAsyncMessage("test:popup", { text, pressed });
     };
     return new Promise((resolve) => {
       popup.messageManager.addMessageListener("test:popup", function heard({ data }) {
         popup.messageManager.removeMessageListener("test:popup", heard);
         resolve(data);
       });
       // The popup can still be loading, and then nobody answers.
       setTimeout(resolve, 5000, null);
       const code = "(" + script + ")(" + JSON.stringify(values[0]) + ")";
       popup.messageManager.loadFrameScript("data:," + encodeURIComponent(code), false);
     });`,
    press,
  );

export const popupText = async (driver: WebDriver) => (await inPopup(driver))?.text ?? "";

export async function pressInPopup(driver: WebDriver, name: string): Promise<void> {
  await driver.wait(
    async () => (await inPopup(driver, name))?.pressed,
    20_000,
    `no "${name}" in the popup`,
  );
}

/** Answers the question of the browser if the extension may read a site. */
export const allowSite = (driver: WebDriver) =>
  driver.wait(
    () =>
      asBrowser<boolean>(
        driver,
        `const question = document.querySelector("#addon-webext-permissions-notification");
         if (!question || question.closest("panel")?.state !== "open") return false;
         question.button.click();
         return true;`,
      ),
    10_000,
    "the browser asked nothing",
  );

export const badge = (driver: WebDriver) =>
  asBrowser<string>(
    driver,
    `const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
     const extension = ExtensionParent.GlobalManager.getExtension(values[0]);
     const { action } = extension.apiManager.global.browserActionFor(extension);
     return action.getContextData(gBrowser.selectedTab).badgeText ?? "";`,
    FIREFOX_ID,
  );

export const find = (driver: WebDriver, what: By) =>
  driver.wait(until.elementLocated(what), 10_000, `not found: ${what}`);
