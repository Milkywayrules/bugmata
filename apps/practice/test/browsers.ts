import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";
import { Builder, By, logging, type WebDriver } from "selenium-webdriver";
import * as chrome from "selenium-webdriver/chrome.js";
import * as firefox from "selenium-webdriver/firefox.js";

export type BrowserName = "chrome" | "firefox";
export type Extension = {
  /** An unpacked folder for Chrome, or a zip file for Firefox. */
  path: string;
  /** The add-on id from the manifest. Only Firefox needs it. */
  id?: string;
};

/** Firefox gives each add-on a random address, unless it is set beforehand. */
const firefoxAddress = "7a1d3c52-5b0e-4f55-9a57-0d2c6f1b8e11";

function find(names: string[]): string | undefined {
  const folders = (process.env.PATH ?? "").split(delimiter);
  for (const path of names.flatMap((name) =>
    name.startsWith("/") ? name : folders.map((dir) => join(dir, name)),
  )) {
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {}
  }
  return undefined;
}

function programs(browser: BrowserName) {
  return browser === "chrome"
    ? {
        app:
          process.env.CHROME_BIN ??
          find([
            "/opt/pw-browsers/chromium",
            "google-chrome-for-testing",
            "chromium",
            "google-chrome",
          ]),
        driver: process.env.CHROMEDRIVER_BIN ?? find(["chromedriver"]),
      }
    : {
        app: process.env.FIREFOX_BIN ?? find(["firefox"]),
        driver: process.env.GECKODRIVER_BIN ?? find(["geckodriver"]),
      };
}

/** Why this browser cannot run here, or undefined when it can. */
export function missing(browser: BrowserName): string | undefined {
  const { app, driver } = programs(browser);
  if (app && driver) return undefined;
  return `${browser} or its driver is not installed. See apps/practice/README.md`;
}

export async function open(browser: BrowserName, extension?: Extension): Promise<WebDriver> {
  const { app, driver } = programs(browser);
  if (!app || !driver) throw new Error(missing(browser));
  // The drivers pass this on to the browser, which then uses Indonesian time.
  process.env.TZ = "Asia/Jakarta";

  if (browser === "chrome") {
    const options = new chrome.Options();
    options.setChromeBinaryPath(app);
    options.addArguments("--headless=new", "--window-size=1280,900");
    if (process.getuid?.() === 0) options.addArguments("--no-sandbox");
    if (extension) {
      options.addArguments(
        `--load-extension=${extension.path}`,
        `--disable-extensions-except=${extension.path}`,
      );
    }
    const logs = new logging.Preferences();
    logs.setLevel(logging.Type.BROWSER, logging.Level.ALL);
    options.setLoggingPrefs(logs);
    return new Builder()
      .forBrowser("chrome")
      .setChromeOptions(options)
      .setChromeService(new chrome.ServiceBuilder(driver))
      .build();
  }

  const options = new firefox.Options();
  options.setBinary(app);
  options.addArguments("-headless", "--width=1280", "--height=900");
  if (extension?.id) {
    options.setPreference(
      "extensions.webextensions.uuids",
      JSON.stringify({ [extension.id]: firefoxAddress }),
    );
  }
  const session = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder(driver))
    .build();
  if (extension) await (session as firefox.Driver).installAddon(extension.path, true);
  return session;
}

export const button = (name: string) => By.xpath(`//button[normalize-space()="${name}"]`);
export const field = (label: string) =>
  By.xpath(`//label[starts-with(normalize-space(), "${label}")]//*[self::input or self::select]`);

/** Waits until the page has no open requests and has shown the last answer. */
export async function settle(driver: WebDriver) {
  await driver.wait(
    () =>
      driver.executeScript<boolean>(
        "return document.readyState === 'complete' && document.documentElement.dataset.open === '0'",
      ),
    10_000,
    "the page did not come to rest",
  );
}
