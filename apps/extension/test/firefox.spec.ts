import { expect, test } from "@playwright/test";
import { By, Key, until, type WebDriver } from "selenium-webdriver";
import { PORTS } from "../../../scripts/dev-env.ts";
import {
  allowSite,
  badge,
  button,
  find,
  type Firefox,
  goToTab,
  openFirefox,
  openPopup,
  popupText,
  pressInPopup,
} from "./firefox.ts";
import { download, readReport, SECRETS } from "./reports.ts";
import { colorsOf, inShort } from "./video.ts";

// One browser for all of these, because a start takes a while.
test.describe.configure({ mode: "serial" });

let firefox: Firefox;
let driver: WebDriver;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  firefox = await openFirefox();
  driver = firefox.driver;
});
test.afterAll(() => firefox?.close());

const expectBadge = (text: string) => expect.poll(() => badge(driver)).toBe(text);

async function openShop(host = "localhost") {
  await driver.switchTo().newWindow("tab");
  await driver.get(`http://${host}:${PORTS.extensionTest}/shop`);
}

async function makeTheBugHappen() {
  await driver.findElement(By.name("email")).sendKeys("qa.person@example.test");
  await driver.findElement(By.name("password")).sendKeys("hunter2hunter2");
  await driver.findElement(By.css("[type=checkbox]")).click();
  await driver.findElement(button("Open Priya Raman")).click();
  await driver.findElement(button("Pay")).click();
  await driver.sleep(500);
}

async function stop() {
  await pressInPopup(driver, "Stop and check");
  // The last screenshot needs the tab in front, and WebDriver goes through all tabs.
  await expectBadge("");
  await goToTab(driver, "/check.html");
}

/** Fills in the words, submits, and gives what the server has then. */
async function submit() {
  await (await find(driver, By.id("title"))).sendKeys("Paying fails in Firefox");
  await driver.findElement(By.id("expected")).sendKeys("I see a receipt.");
  await driver.findElement(By.id("actual")).sendKeys("Nothing happens.", Key.TAB);
  await driver.findElement(button("Submit")).click();
  const open = await driver.wait(
    until.elementLocated(By.linkText("Open the report")),
    15_000,
    "the report did not arrive",
  );
  const address = (await open.getAttribute("href"))!;
  // So that the next test finds only its own.
  await driver.close();
  await goToTab(driver, "/options.html");
  return readReport(address);
}

test("connects to a project", async () => {
  // Opens by itself after the installation. WebDriver may not go there on its own.
  await goToTab(driver, "/options.html");
  const address = await find(driver, By.id("server"));
  await address.sendKeys(`http://localhost:${PORTS.extensionTest}`);
  const page = await driver.getWindowHandle();
  const before = await driver.getAllWindowHandles();
  await driver.findElement(button("Connect")).click();

  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length > before.length,
    10_000,
    "the sign-in window did not open",
  );
  const opened = (await driver.getAllWindowHandles()).find((handle) => !before.includes(handle));
  await driver.switchTo().window(opened!);
  await (await find(driver, button("Allow"))).click();
  await driver.switchTo().window(page);
  await find(driver, button("Disconnect"));
});

test("asks for a site, records a bug there and sends it", async () => {
  // The test build may already read localhost, but not this name of the same machine.
  await openShop("127.0.0.1");
  await openPopup(driver);
  await pressInPopup(driver, "Record");
  await allowSite(driver);
  await expectBadge("REC");
  await driver.findElement(By.css("select")).sendKeys(Key.ARROW_DOWN);
  // An editor that handles the keys itself.
  await driver.findElement(By.id("notes")).sendKeys("Rina Putri", Key.BACK_SPACE);
  await makeTheBugHappen();
  await openPopup(driver);
  await stop();
  await find(driver, button("Submit"));
  const text = await driver.findElement(By.css("body")).getText();
  for (const secret of [...SECRETS, "Peru", "Rina Putr"]) expect(text).not.toContain(secret);
  await driver.findElement(By.xpath(`//button[contains(., "Show option")]`)).click();
  await find(driver, By.xpath(`//li[contains(., 'Chose "Peru"')]`));

  const { report, steps, requests, logs, all } = await submit();
  for (const secret of [...SECRETS, "Rina Putr"]) expect(all).not.toContain(secret);
  // Selenium scrolls to some fields by itself, and that can split a step in two.
  const names = steps
    .filter(({ action }) => action !== "scroll")
    .map(({ action, name }) => `${action} ${name}`);
  expect(names.filter((name, at) => name !== names[at - 1])).toEqual([
    "select Country",
    "type Notes",
    "type Email",
    "type Password",
    "check I agree",
    "click Open Priya Raman",
    "click Pay",
  ]);
  expect(steps[0]).toMatchObject({ chosen: "Peru" });
  expect(requests).toMatchObject([{ method: "POST", status: 500 }]);
  expect(logs).toMatchObject([
    { kind: "error", text: "draft: [masked]" },
    { kind: "error", text: "payment failed for [masked] with [masked]: 500" },
    { kind: "exception", text: "TypeError: cart.total is not a function" },
  ]);
  expect(report.environment.browser).toMatch(/^Firefox \d+$/);
  expect(report.capture.assets).toMatchObject([{ kind: "screenshot", state: "ready" }]);
});

test("records a video, and warns that it shows the whole screen", async () => {
  await openShop();
  await openPopup(driver);
  await pressInPopup(driver, "Add video");
  await pressInPopup(driver, "Record");
  await goToTab(driver, "/video.html");
  const help = await (await find(driver, By.css("main"))).getText();
  expect(help).toContain("Pick one window, not your whole screen");
  await driver.findElement(button("Choose the window")).click();
  await find(driver, button("Stop and check"));
  await goToTab(driver, "/shop");
  await expectBadge("REC");
  await makeTheBugHappen();
  await driver.sleep(1500);
  await openPopup(driver);
  await driver.wait(async () => (await popupText(driver)).includes("Recording with video"), 5000);
  await stop();
  await find(driver, By.css("video"));
  await find(driver, By.xpath(`//*[text()="This looks like your whole screen"]`));
  const { report } = await submit();
  const video = report.capture.assets.find(({ kind }) => kind === "video")!;
  expect(video).toMatchObject({ state: "ready" });
  expect(video.duration_ms).toBeGreaterThan(1500);
  expect((await download(video)).includes("V_VP")).toBe(true);
});

test("a video never shows a site that QA did not allow", async () => {
  await openShop();
  // The earlier tests left more tabs with this page.
  const shop = await driver.getWindowHandle();
  await openPopup(driver);
  await pressInPopup(driver, "Add video");
  await pressInPopup(driver, "Record");
  await goToTab(driver, "/video.html");
  await driver.findElement(button("Choose the window")).click();
  await find(driver, button("Stop and check"));
  await driver.switchTo().window(shop);
  await expectBadge("REC");
  await driver.sleep(1500);
  await driver.get(`http://other.localhost:${PORTS.extensionTest}/red`);
  await expectBadge("II");
  await driver.sleep(1000);
  // Slow to paint, so the other site stays in view for a while.
  await driver.get(`http://localhost:${PORTS.extensionTest}/slow`);
  await driver.sleep(2500);
  await driver.get(`http://other.localhost:${PORTS.extensionTest}/red`);
  await driver.sleep(1000);
  // Draws itself late, and leaves with a link, as people do.
  await driver.executeScript(
    "location.href = arguments[0]",
    `http://localhost:${PORTS.extensionTest}/busy`,
  );
  await driver.sleep(4500);
  await driver.get(`http://other.localhost:${PORTS.extensionTest}/red`);
  await driver.sleep(300);
  await openPopup(driver);
  await stop();
  const video = await find(driver, By.css("video"));
  await driver.wait(() => driver.executeScript("return arguments[0].duration > 4", video), 5000);
  const colors = await driver.executeScript<string[]>(`return (${colorsOf})(arguments[0])`, video);
  expect(inShort(colors)).toEqual(["light", "black", "light", "black", "light", "black"]);
  await driver.close();
  await goToTab(driver, "/options.html");
});

test("shows the shortcuts, and opens the place to change them", async () => {
  await goToTab(driver, "/options.html");
  const keys = await driver.findElements(By.css("kbd"));
  const shown = await Promise.all(keys.map((key) => key.getText()));
  expect(shown.join(" ")).toBe("Alt Shift U Alt Shift K Alt Shift S");
  const before = await driver.getAllWindowHandles();
  await driver.findElement(button("Change shortcuts (opens a new tab)")).click();
  await driver.wait(
    async () => (await driver.getAllWindowHandles()).length > before.length,
    5000,
    "the page with the shortcuts did not open",
  );
});

test("disconnects", async () => {
  await goToTab(driver, "/options.html");
  await (await find(driver, button("Disconnect"))).click();
  const status = await driver.findElement(By.css("output"));
  await driver.wait(until.elementTextIs(status, "This browser is no longer connected."), 10_000);
});
