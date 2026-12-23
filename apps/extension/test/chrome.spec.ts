import { fileURLToPath } from "node:url";
import { AxeBuilder } from "@axe-core/playwright";
import { type BrowserContext, test as base, chromium, expect, type Page } from "@playwright/test";
import { EXTENSION_REDIRECTS, PORTS } from "../../../scripts/dev-env.ts";

const folder = fileURLToPath(new URL("../.output/chrome-mv3-test", import.meta.url));
const origin = new URL(EXTENSION_REDIRECTS.chrome).hostname.replace(".chromiumapp.org", "");
const at = (page: string) => `chrome-extension://${origin}/${page}`;
const server = `localhost:${PORTS.extensionTest}`;

const test = base.extend<{ context: BrowserContext; settings: Page }>({
  // oxlint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      reducedMotion: "reduce",
      args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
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
});

/** Types the address and gives an answer in the window that opens. */
async function connect(page: Page, answer: "Allow" | "Refuse") {
  await page.getByLabel("Address").fill(`http://${server}`);
  const opened = page.context().waitForEvent("page");
  await page.getByRole("button", { name: "Connect" }).click();
  await (await opened).getByRole("button", { name: answer }).click();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations).toEqual([]);
}

test("connects this browser to a project, and disconnects it", async ({ context, settings }) => {
  await expectAccessible(settings);
  await connect(settings, "Allow");
  const heading = settings.getByRole("heading", { name: "This browser is connected" });
  await expect(heading).toBeFocused();
  await expect(settings.getByText(server)).toBeVisible();
  await expectAccessible(settings);

  const popup = await context.newPage();
  await popup.goto(at("popup.html"));
  await expect(popup.getByText("Connected to")).toBeVisible();
  await expectAccessible(popup);

  const signOut = settings.waitForResponse((answer) => answer.request().method() === "DELETE");
  await settings.getByRole("button", { name: "Disconnect" }).click();
  expect((await signOut).status()).toBe(200);
  await expect(settings.getByRole("status")).toHaveText("This browser is no longer connected.");
  await popup.reload();
  await expect(popup.getByRole("button", { name: "Connect" })).toBeVisible();
});

test("explains a refusal and a wrong address", async ({ settings }) => {
  await connect(settings, "Refuse");
  await expect(settings.getByText("You chose not to connect.")).toBeVisible();
  await settings.getByLabel("Address").fill("http://bugs.example.com");
  await settings.getByRole("button", { name: "Connect" }).click();
  await expect(settings.getByText("must start with https")).toBeVisible();
  await expectAccessible(settings);
});

test("two open tabs never lose track of a token", async ({ context, settings }) => {
  const other = await context.newPage();
  await other.goto(at("options.html"));
  await connect(settings, "Allow");
  // The other tab hears of the connection, and can end it.
  const signOut = other.waitForResponse((answer) => answer.request().method() === "DELETE");
  await other.getByRole("button", { name: "Disconnect" }).click();
  expect((await signOut).status()).toBe(200);
  await expect(settings.getByRole("button", { name: "Connect" })).toBeVisible();
});

test("sends no code when another server answered", async ({ context, settings }) => {
  const sent: string[] = [];
  context.on("request", (request) => sent.push(request.url()));
  await settings.getByLabel("Address").fill(`http://${server}`);
  const opened = context.waitForEvent("page");
  await settings.getByRole("button", { name: "Connect" }).click();
  const page = await opened;
  await page.waitForURL(/connect/);
  const asked = new URL(page.url()).searchParams;
  const answer = new URLSearchParams({ state: asked.get("state")!, code: "c".repeat(43) });
  answer.set("iss", "https://real.example");
  await page
    .evaluate((url) => location.assign(url), `${asked.get("redirect_uri")}?${answer}`)
    .catch(() => {});
  await expect(settings.getByText("came from another server")).toBeVisible();
  expect(sent.filter((url) => url.includes("/connections/token"))).toEqual([]);
});
