// Playwright cannot load an extension in Firefox, so this uses Selenium with a
// Firefox in Docker. The image is fixed by its digest.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { Builder, By, until, type WebDriver } from "selenium-webdriver";
import { type Driver, Options } from "selenium-webdriver/firefox.js";
import { PORTS } from "../../../scripts/dev-env.ts";

const IMAGE =
  "selenium/standalone-firefox@sha256:d421ca0bd99ec42f00a11bbf0a440b5427a1a1a912ab976c5f102c07453d04a6";
const PORT = 4605;
const zip = fileURLToPath(new URL("../.output/firefox-test.zip", import.meta.url));
const button = (name: string) => By.xpath(`//button[normalize-space()="${name}"]`);

let container = "";
let driver: WebDriver;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  // Without --allow-system-access, WebDriver may not touch the pages of an extension.
  const run = "run --detach --rm --quiet --network=host --shm-size=1g --entrypoint=geckodriver";
  const driverOptions = `--allow-system-access --host=127.0.0.1 --port=${PORT}`;
  container = execFileSync("docker", [...run.split(" "), IMAGE, ...driverOptions.split(" ")], {
    encoding: "utf8",
  }).trim();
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
  options.addArguments("-headless");
  driver = await new Builder()
    .usingServer(`http://127.0.0.1:${PORT}`)
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .build();
  await (driver as Driver).installAddon(zip, true);
});

test.afterAll(async () => {
  await driver?.quit();
  if (container) execFileSync("docker", ["stop", "--time=2", container]);
});

test("connects Firefox to a project, and disconnects it", async () => {
  // Opens by itself after the installation. WebDriver may not go there on its own.
  await driver.wait(
    async () => {
      for (const handle of await driver.getAllWindowHandles()) {
        await driver.switchTo().window(handle);
        if ((await driver.getCurrentUrl()).endsWith("/options.html")) return true;
      }
      return false;
    },
    10_000,
    "the settings did not open",
  );
  const address = await driver.wait(until.elementLocated(By.id("server")), 10_000);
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
  await driver.wait(until.elementLocated(button("Allow")), 10_000).click();

  await driver.switchTo().window(page);
  await driver.wait(until.elementLocated(button("Disconnect")), 10_000).click();
  const status = await driver.findElement(By.css("output"));
  await driver.wait(until.elementTextIs(status, "This browser is no longer connected."), 10_000);
});
