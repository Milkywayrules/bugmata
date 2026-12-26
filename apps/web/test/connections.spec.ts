import { expect } from "@playwright/test";
import * as api from "@bugmata/contract/client";
import { FIRST_WORKSPACE_NAME } from "@bugmata/contract/rules";
import { clientOf, expectAccessible, keepWatching, signIn, test } from "./person.ts";

test("a person makes a token, sees what it may do, and ends it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("banner").getByRole("button", { name: "@example.test" }).click();
  await page.getByRole("menuitem", { name: "Connections" }).click();
  await expect(page.getByText("Nothing is connected")).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("Where will you use it?").fill("CI <b>shop</b>");
  await page.getByLabel("Days until it ends").fill("30");
  await page.getByRole("button", { name: "Make token" }).click();
  await expect(page.getByText("You can't see it again")).toBeVisible();
  await expect(page.getByText(`BUGMATA_SERVER=${new URL(page.url()).origin}`)).toBeVisible();
  const line = await page.getByText("BUGMATA_TOKEN=").textContent();
  const client = clientOf(page, line!.split("=")[1]);
  const { via_token } = await api.getMe({ client });
  expect(via_token!.scopes.toSorted()).toEqual(["reports:read", "reports:work"]);
  await expectAccessible(page);

  await page.reload();
  await expect(page.getByText("BUGMATA_TOKEN=")).toBeHidden();
  const list = page.getByRole("list", { name: "Connections" });
  await expect(list).toContainText("CI <b>shop</b>");
  await expect(list).toContainText(`My first project in ${FIRST_WORKSPACE_NAME}`);
  await expect(list).toContainText(
    "Reads reports, takes and assigns reports, and hands over fixes",
  );
  await expect(list).toContainText("Last used");

  const end = page.getByRole("button", { name: "End the connection: CI <b>shop</b>" });
  await end.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(end).toBeFocused();
  await end.click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "End connection" }).click();
  await expect(page.getByText("Nothing is connected")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connections", exact: true })).toBeFocused();
  await expect(api.getMe({ client })).rejects.toThrow();
});

test("a connection stays in the list when ending it did not work", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const { workspaces } = await api.getMe({ client });
  const [first] = workspaces[0]!.projects;
  const second = await api.createProject(workspaces[0]!.id, { name: "Second" }, { client });
  await api.createToken(first!.id, { name: "Old", scopes: ["reports:create"] }, { client });
  await page.goto("/connections");
  const list = page.getByRole("list", { name: "Connections" });
  await expect(list).toContainText("Sends reports");
  await expect(list).toContainText("Never used");
  await page.route("**/tokens/*", (route) => route.abort());
  await page.getByRole("button", { name: "End the connection: Old" }).click();
  await page.getByRole("button", { name: "End connection" }).click();
  await expect(page.getByRole("alertdialog").getByRole("alert")).toContainText(
    "could not be reached",
  );
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(list).toContainText("Old");

  // With two projects, nothing is chosen for the person.
  await page.getByLabel("Where will you use it?").fill("CI");
  await page.getByRole("button", { name: "Make token" }).click();
  await expect(page.getByLabel("Project", { exact: true })).toBeFocused();
  await page.getByLabel("Project", { exact: true }).selectOption("Second");
  await page.getByRole("button", { name: "Make token" }).dblclick();
  await expect(list).toContainText(`Second in ${FIRST_WORKSPACE_NAME}`);
  const { tokens } = await api.listTokens(second.id, { client });
  expect(tokens.map(({ name }) => name)).toEqual(["CI"]);
});

test("a new token stays on the page until the person has it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const { workspaces } = await api.getMe({ client });
  await page.goto("/connections");
  const name = page.getByLabel("Where will you use it?");
  const make = page.getByRole("button", { name: "Make token" });
  // A slow list does not hold back the secret.
  await page.route("**/tokens", async (route) => {
    if (route.request().method() === "POST") return route.fallback();
    await route.abort();
  });
  for (const each of ["CI", "Cloud"]) {
    await name.fill(each);
    await make.click();
    await expect(page.getByRole("region", { name: `Token: ${each}` })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Token: CI" })).toBeVisible();
  await page.unroute("**/tokens");

  // A second project comes in, and the connection is bad.
  await api.createProject(workspaces[0]!.id, { name: "Second" }, { client });
  let isBad = true;
  await page.route("**/tokens", (route) => (isBad ? route.abort() : route.continue()));
  await name.focus();
  await page.evaluate(() => {
    const later = Date.now() + 120_000;
    Date.now = () => later;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByLabel("Project", { exact: true })).toBeVisible();
  await expect(name).toBeFocused();
  await expect(page.getByText("BUGMATA_TOKEN=")).toHaveCount(2);
  await expect(page.getByRole("alert")).toContainText("Second", { timeout: 15_000 });
  isBad = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(page.getByRole("list", { name: "Connections" })).toContainText("Connected");

  // An ended token needs no copy, and leaves the list even if that can't load again.
  isBad = true;
  await page.getByRole("button", { name: "End the connection: Cloud" }).click();
  await page.getByRole("button", { name: "End connection" }).click();
  await expect(page.getByText("Connection ended: Cloud")).toBeVisible({ timeout: 15_000 });
  const list = page.getByRole("list", { name: "Connections" });
  await expect(list).toContainText("CI");
  await expect(list).not.toContainText("Cloud");
  await expect(page.getByText("BUGMATA_TOKEN=")).toHaveCount(1);
  await page.getByRole("button", { name: "Done, I saved it" }).click();
  await expect(page.getByText("BUGMATA_TOKEN=")).toHaveCount(0);
});

test("two projects with one name show their workspace", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await keepWatching(other);
  await other.goto("/");
  await signIn(other);
  const boss = clientOf(other);
  const [theirs] = (await api.getMe({ client: boss })).workspaces;
  await api.renameWorkspace(theirs!.id, { name: "Shop" }, { client: boss });
  const email = `${crypto.randomUUID()}@example.test`;
  await api.createInvitation(theirs!.id, { email, role: "member", is_qa: false }, { client: boss });
  await page.goto("/");
  await signIn(page, email);
  const client = clientOf(page);
  const { invitations } = await api.listReceivedInvitations({ client });
  await api.acceptInvitation(invitations[0]!.id, { client });
  await page.goto("/connections");
  const project = page.getByLabel("Project", { exact: true });
  await project.selectOption("My first project (Shop)");
  await expect(project).toHaveAccessibleDescription("In the workspace Shop");
});
