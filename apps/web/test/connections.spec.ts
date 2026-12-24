import { expect, test } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { clientOf, expectAccessible, signIn } from "./person.ts";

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
  await expect(page.getByText(`USETARSEE_SERVER=${new URL(page.url()).origin}`)).toBeVisible();
  const line = await page.getByText("USETARSEE_TOKEN=").textContent();
  const client = clientOf(page, line!.split("=")[1]);
  const { via_token } = await api.getMe({ client });
  expect(via_token!.scopes.toSorted()).toEqual(["reports:read", "reports:work"]);
  await expectAccessible(page);

  await page.reload();
  await expect(page.getByText("USETARSEE_TOKEN=")).toBeHidden();
  const list = page.getByRole("list", { name: "Connections" });
  await expect(list).toContainText("CI <b>shop</b>");
  await expect(list).toContainText("My first project in My workspace");
  await expect(list).toContainText("Reads reports, takes reports and hands over fixes");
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
  await page.getByRole("button", { name: "Make token" }).click();
  await expect(list).toContainText("Second in My workspace");
  const { tokens } = await api.listTokens(second.id, { client });
  expect(tokens.map(({ name }) => name)).toEqual(["CI"]);
});
