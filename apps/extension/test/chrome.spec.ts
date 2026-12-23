import { at, connect, expectAccessible, server, test } from "./chrome.ts";
import { expect } from "@playwright/test";

test("connects this browser to a project, and disconnects it", async ({ context, settings }) => {
  await expectAccessible(settings);
  await connect(settings, "Allow");
  const heading = settings.getByRole("heading", { name: "This browser is connected" });
  await expect(heading).toBeFocused();
  await expect(settings.getByText(server)).toBeVisible();
  await expectAccessible(settings);

  const popup = await context.newPage();
  await popup.goto(at("popup.html"));
  await expect(popup.getByText("Reports go to")).toBeVisible();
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
