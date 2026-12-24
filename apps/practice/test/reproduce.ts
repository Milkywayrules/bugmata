import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { By, Key, Origin, type Actions, type WebDriver, type WebElement } from "selenium-webdriver";
import { account, cardNumber, noteText } from "../src/planted-secrets.ts";
import { button, field, settle } from "./browsers.ts";

export type Reproduction = {
  /** Does what the steps in bugs.ts say, starting from the bug's page. */
  steps: (driver: WebDriver) => Promise<void>;
  /** The size of the window before the page opens, when it matters. */
  window?: { width: number; height: number };
  /** Reads the one thing on the page that shows whether the bug happened. */
  result: (driver: WebDriver) => Promise<string>;
  whenBroken: string;
  whenFixed: string;
};

const text = (driver: WebDriver, selector: string) =>
  driver.findElement(By.css(selector)).getText();
const status = (driver: WebDriver) => text(driver, "[role=status]");
const count = async (driver: WebDriver, selector: string) =>
  String((await driver.findElements(By.css(selector))).length);

async function type(driver: WebDriver, label: string, value: string) {
  const input = await driver.findElement(field(label));
  await input.clear();
  await input.sendKeys(value);
}
const press = async (driver: WebDriver, name: string) => driver.findElement(button(name)).click();
/** With the keyboard, because a driver's click makes events that a page could fake, and our recorder ignores those. */
const choose = async (driver: WebDriver, label: string, option: string) =>
  driver.findElement(field(label)).sendKeys(option);

// The published types do not know this method yet.
type WithWheel = Actions & {
  scroll(x: number, y: number, deltaX: number, deltaY: number, origin: WebElement): Actions;
};
/** Chrome sometimes drops a turn of the wheel right after a page opens, so this tries again. */
async function wheelDown(driver: WebDriver, element: WebElement) {
  const place = () => driver.executeScript<number>("return arguments[0].scrollTop", element);
  const start = await place();
  for (let tries = 0; tries < 3; tries++) {
    await (driver.actions() as WithWheel).scroll(0, 0, 0, 5_000, element).perform();
    const moved = driver.wait(async () => (await place()) > start, 1_000);
    if (await moved.catch(() => false)) return;
  }
  throw new Error("The list does not scroll");
}

export const reproductions: Record<string, Reproduction> = {
  "stale-search": {
    steps: (driver) => type(driver, "Search", "sari"),
    result: (driver) => count(driver, "#customers li"),
    whenBroken: "4",
    whenFixed: "1",
  },
  "apostrophe-name": {
    steps: async (driver) => {
      await type(driver, "Name", "Nur'aini");
      await type(driver, "Email", "nuraini@example.com");
      await press(driver, "Add customer");
    },
    result: status,
    whenBroken: "",
    whenFixed: "Customer added.",
  },
  "coupon-stays": {
    steps: async (driver) => {
      await type(driver, "Coupon", "HEMAT10");
      await press(driver, "Apply");
      await driver.wait(
        async () => driver.findElement(button("Remove coupon")).isDisplayed(),
        5_000,
      );
      await press(driver, "Remove coupon");
      await settle(driver);
      await driver.findElement(By.linkText("Go to checkout")).click();
      await driver.wait(async () => (await driver.getCurrentUrl()).endsWith("/checkout"), 5_000);
    },
    result: (driver) => text(driver, "#total"),
    whenBroken: "Rp180,000",
    whenFixed: "Rp200,000",
  },
  "order-without-coupon": {
    steps: (driver) => press(driver, "Place order"),
    result: status,
    whenBroken: "",
    whenFixed: "Order 1013 was placed.",
  },
  "day-early": {
    steps: (driver) => choose(driver, "Delivery day", "Tuesday 12 January 2027"),
    result: (driver) => text(driver, "#arrival"),
    whenBroken: "Arrives on 2027-01-11.",
    whenFixed: "Arrives on 2027-01-12.",
  },
  "wrong-order": {
    steps: async (driver) => {
      await choose(driver, "Sort by", "Highest total");
      await driver.findElement(By.css("#rows tr:nth-child(2) button")).click();
    },
    result: (driver) => text(driver, "#order h2"),
    whenBroken: "Order 1002",
    whenFixed: "Order 1009",
  },
  "archives-too-many": {
    steps: async (driver) => {
      await driver.findElement(By.id("all")).click();
      await press(driver, "Archive selected");
    },
    result: status,
    whenBroken: "12 orders were archived.",
    whenFixed: "5 orders were archived.",
  },
  "double-refund": {
    steps: async (driver) =>
      driver
        .actions()
        .doubleClick(await driver.findElement(button("Refund order")))
        .perform(),
    result: status,
    whenBroken: "2 refunds were sent.",
    whenFixed: "1 refund was sent.",
  },
  "enter-loses-note": {
    steps: async (driver) => {
      const marker = "return window.stayed = true";
      await driver.executeScript(marker);
      await type(driver, "Note", noteText);
      await driver.findElement(field("Note")).sendKeys(Key.ENTER);
      // Give the page time to leave, which is what the bug makes it do.
      await driver
        .wait(async () => !(await driver.executeScript("return window.stayed")), 1_000)
        .catch(() => {});
    },
    result: async (driver) =>
      (await driver.findElement(By.id("order")).isDisplayed())
        ? text(driver, "#saved-note")
        : "order list",
    whenBroken: "order list",
    whenFixed: noteText,
  },
  "drag-to-end": {
    steps: async (driver) => {
      const [first, last] = [
        await driver.findElement(By.css("#products li:first-child")),
        await driver.findElement(By.css("#products li:last-child")),
      ];
      const { height } = await last.getRect();
      await driver
        .actions()
        .move({ origin: first })
        .press()
        .move({ origin: last, y: Math.floor(height / 4), duration: 200 })
        .release()
        .perform();
    },
    result: async (driver) => (await text(driver, "#products")).split("\n").join(", "),
    whenBroken: "Bali beans, Flores beans, Toraja beans",
    whenFixed: "Bali beans, Flores beans, Toraja beans, Aceh beans",
  },
  "capital-file-name": {
    steps: async (driver) => {
      const file = join(await mkdtemp(join(tmpdir(), "practice-")), "IMG_0042.JPG");
      await writeFile(file, "not a real photo");
      await driver.findElement(By.id("photo")).sendKeys(file);
    },
    result: status,
    whenBroken: "Only JPG and PNG files are allowed.",
    whenFixed: "The photo was added.",
  },
  "repeated-activity": {
    steps: async (driver) => {
      const list = await driver.findElement(By.id("activity"));
      for (const entries of [40, 60]) {
        // A busy Chrome sometimes drops a turn of the wheel. A person then turns it again.
        await driver.wait(
          async () => {
            await wheelDown(driver, list);
            return (await driver.findElements(By.css("#activity p"))).length >= entries;
          },
          5_000,
          `the list never reached ${entries} entries`,
          200,
        );
      }
    },
    result: (driver) => text(driver, "#activity p:last-child"),
    whenBroken: "Entry 40: order updated",
    whenFixed: "Entry 60: order updated",
  },
  "endless-export": {
    steps: (driver) => press(driver, "Export"),
    result: status,
    whenBroken: "Preparing…",
    whenFixed: "12 rows are ready.",
  },
  "covered-save": {
    window: { width: 700, height: 700 },
    steps: async (driver) => {
      await type(driver, "Shop name", "Practice Roastery 2");
      // A person clicks a place on the screen, not an element.
      const { x, y, width, height } = await driver.findElement(button("Save")).getRect();
      const at = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
      await driver
        .actions()
        .move({ origin: Origin.VIEWPORT, ...at })
        .click()
        .perform();
    },
    result: status,
    whenBroken: "",
    whenFixed: "Saved.",
  },
  "capital-email": {
    steps: async (driver) => {
      await type(driver, "Email", account.email.replace("t", "T"));
      await type(driver, "Password", account.password);
      await press(driver, "Sign in");
    },
    result: status,
    whenBroken: "The email or password is wrong.",
    whenFixed: "You are signed in as Practice tester.",
  },
  "valid-card-refused": {
    steps: async (driver) => {
      await driver.switchTo().frame(driver.findElement(By.css("iframe")));
      await settle(driver);
      await type(driver, "Card number", cardNumber);
      await type(driver, "Expiry", "01/27");
      await press(driver, "Pay");
    },
    result: status,
    whenBroken: "This card has expired.",
    whenFixed: "The card was accepted.",
  },
};
