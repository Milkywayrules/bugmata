import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { chromium } from "@playwright/test";
import { Builder, By, logging, type WebDriver } from "selenium-webdriver";
import * as chrome from "selenium-webdriver/chrome.js";
import * as firefox from "selenium-webdriver/firefox.js";
import { goToTab } from "../../extension/test/firefox.ts";

export type BrowserName = "chrome" | "firefox";
export type Extension = {
  /** An unpacked folder for Chrome, or a zip file for Firefox. */
  path: string;
};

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

const major = (program?: string) =>
  program && / (\d+)\./.exec(execFileSync(program, ["--version"], { encoding: "utf8" }))?.[1];

/**
 * Branded Chrome loads no extension from a folder, so this is the browser that Playwright downloads.
 * GitHub sets CHROME_BIN to the branded one, so that is not used.
 */
function chromePrograms() {
  const app = find([chromium.executablePath()]);
  const driver = process.env.CHROMEDRIVER_BIN ?? find(["chromedriver"]);
  // A driver works only with its own version. Without one, Selenium downloads it.
  return { app, driver: app && major(driver) === major(app) ? driver : undefined };
}

const firefoxPrograms = () => ({
  app: process.env.FIREFOX_BIN ?? find(["firefox"]),
  driver: process.env.GECKODRIVER_BIN ?? find(["geckodriver"]),
});

/** Why this browser cannot run here, or undefined when it can. */
export function missing(browser: BrowserName): string | undefined {
  if (browser === "chrome" && chromePrograms().app) return undefined;
  const { app, driver } = firefoxPrograms();
  if (browser === "firefox" && app && driver) return undefined;
  return `${browser} or its driver is not installed. See apps/practice/README.md`;
}

export async function open(browser: BrowserName, extension?: Extension): Promise<WebDriver> {
  const problem = missing(browser);
  if (problem) throw new Error(problem);
  if (extension && !existsSync(extension.path)) {
    throw new Error(`${extension.path} is missing. Run in the root: bun run build:test`);
  }
  // The drivers pass this on to the browser, which then uses Indonesian time.
  process.env.TZ = "Asia/Jakarta";

  if (browser === "chrome") {
    const { app, driver } = chromePrograms();
    const options = new chrome.Options();
    options.setChromeBinaryPath(app!);
    options.addArguments("--headless=new", "--window-size=1280,900");
    // As Playwright does. New versions of Ubuntu refuse a sandbox to a downloaded browser,
    // and these tests open only our own pages on this machine.
    options.addArguments("--no-sandbox");
    if (extension) {
      options.addArguments(
        `--load-extension=${extension.path}`,
        `--disable-extensions-except=${extension.path}`,
        // Lets a test press our button in the toolbar.
        "--enable-unsafe-extension-debugging",
      );
    }
    const logs = new logging.Preferences();
    logs.setLevel(logging.Type.BROWSER, logging.Level.ALL);
    options.setLoggingPrefs(logs);
    // Otherwise it takes the one on the PATH, whatever its version is.
    if (!driver) process.env.SE_SKIP_DRIVER_IN_PATH = "true";
    return new Builder()
      .forBrowser("chrome")
      .setChromeOptions(options)
      .setChromeService(new chrome.ServiceBuilder(driver))
      .build();
  }

  const { app, driver } = firefoxPrograms();
  const options = new firefox.Options();
  options.setBinary(app!);
  options.addArguments("-headless", "--width=1280", "--height=900");
  const service = new firefox.ServiceBuilder(driver!);
  // Without this, WebDriver may not touch the pages of an extension.
  if (extension) service.addArguments("--allow-system-access");
  const session = await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(service)
    .build();
  if (extension) {
    await (session as firefox.Driver).installAddon(extension.path, true);
    // Its settings open by themselves, in the empty first tab. Everything else needs another one.
    await goToTab(session, "/options.html");
    await session.switchTo().newWindow("tab");
  }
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
