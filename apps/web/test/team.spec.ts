import { type Browser, expect, type Page, test } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { clientOf, expectAccessible, signIn } from "./person.ts";

const newEmail = () => `${crypto.randomUUID()}@example.test`;

async function openTeam(page: Page, name?: string) {
  const { workspaces } = await api.getMe({ client: clientOf(page) });
  const workspace = workspaces.find((each) => !name || each.name === name)!;
  await page.goto(`/team/${workspace.id}`);
  return workspace;
}

/** Someone else, in a browser of their own. */
async function another(browser: Browser, email: string, path = "/") {
  const page = await (await browser.newContext()).newPage();
  await page.goto(path);
  await signIn(page, email);
  return page;
}

test("someone is invited, joins with a name, gets another role and is removed", async ({
  page,
  browser,
}) => {
  const [boss, email] = [newEmail(), newEmail()];
  await page.goto("/");
  await signIn(page, boss);
  await openTeam(page);
  await page.getByRole("textbox", { name: "Workspace name" }).fill("Shop <b>team</b>");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("heading", { name: "Team of Shop <b>team</b>" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: /^My first project$/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("checkbox", { name: "Checks fixes (QA)" }).check();
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.getByText("Invitation sent")).toBeVisible();
  const waiting = page.getByRole("list", { name: "Not answered yet" });
  await expect(waiting).toContainText(`${email}Member, checks fixes.`);

  const guest = await another(browser, email, "/invitations");
  await expect(guest.getByRole("link", { name: "1 invitation" })).toBeVisible();
  const invitation = guest.getByRole("list", { name: "Invitations" }).getByRole("listitem");
  await expect(invitation).toContainText(boss);
  await expect(invitation).toContainText("Shop <b>team</b>");
  await expectAccessible(guest);
  const accept = guest.getByRole("button", { name: "Accept" });
  await accept.click();
  await expect(guest.getByLabel("Your name")).toBeFocused();
  await guest.getByLabel("Your name").fill("Budi");
  await accept.click();
  await expect(guest).toHaveURL(/\/projects\//);
  await expect(guest.locator("#main")).toBeFocused();
  await expect(guest.getByRole("navigation", { name: "Projects" })).toContainText(
    "in Shop <b>team</b>",
  );
  await expect(guest.getByRole("link", { name: "1 invitation" })).toBeHidden();

  // A member sees the team, and can only leave it.
  await openTeam(guest, "Shop <b>team</b>");
  const seen = guest.getByRole("list", { name: "People" });
  await expect(seen.getByRole("listitem")).toHaveCount(2);
  await expect(seen.getByRole("button")).toHaveText(["Leave"]);
  await expect(guest.getByLabel("Email")).toBeHidden();

  await page.reload();
  await expect(waiting).toBeHidden();
  await page.getByRole("button", { name: "Change role: Budi" }).click();
  await page.getByRole("dialog").getByLabel("Role").selectOption("Admin");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Change role: Budi" })).toBeFocused();
  await expect(page.getByRole("list", { name: "People" })).toContainText("BudiAdmin, checks fixes");

  // An admin invites members only, and cannot touch the owner.
  await guest.reload();
  await expect(guest.getByLabel("Email")).toBeVisible();
  await expect(guest.getByLabel("Role", { exact: true })).toBeHidden();
  await expect(seen.getByRole("button")).toHaveText(["Leave"]);

  await page.getByRole("button", { name: "Remove: Budi" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("They lose access");
  await expectAccessible(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name: "People" })).toBeFocused();
  await expect(page.getByRole("list", { name: "People" })).not.toContainText("Budi");
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "People" })).toBeHidden();
});

test("an invitation can be taken back or declined, and says when no mail went out", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  await openTeam(page);
  await page.route("**/invitations", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const answer = await route.fetch();
    return route.fulfill({
      response: answer,
      json: { ...(await answer.json()), email_sent: false },
    });
  });
  const invite = page.getByRole("button", { name: "Invite", exact: true });
  await page.getByLabel("Email").fill(email);
  await invite.click();
  await expect(page.getByText("No email went out")).toBeVisible();
  await expect(page.getByText(`Ask ${email} to sign in`)).toBeVisible();

  const guest = await another(browser, email, "/invitations");
  await guest.getByRole("button", { name: "Decline" }).click();
  await expect(guest.getByText("No invitations")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Invitations", exact: true })).toBeFocused();

  await page.unrouteAll();
  await page.getByLabel("Email").fill(email);
  await invite.click();
  await expect(page.getByText("No email went out")).toBeHidden();
  await page.getByRole("button", { name: `Take back the invitation for ${email}` }).click();
  await expect(page.getByRole("heading", { name: "Invite someone" })).toBeFocused();
  await expect(page.getByText("Not answered yet")).toBeHidden();

  // The mail can be older than that.
  await guest.reload();
  await expect(guest.getByText("No invitations")).toBeVisible();
});

test("the last owner can't leave, and a refused invitation says why", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page, email);
  await openTeam(page);
  await page.getByRole("button", { name: "Leave" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Leave" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A workspace needs an owner");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Leave" })).toBeFocused();

  await page.getByRole("button", { name: "Change role: You" }).click();
  await page.getByRole("dialog").getByLabel("Role").selectOption("Member");
  await expect(page.getByText("You can't undo this yourself")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("needs an owner");
  await page.keyboard.press("Escape");

  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("already in the workspace");
});

test("a person gives themselves a name, and leaves a workspace of somebody else", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  const { workspaces } = await api.getMe({ client: clientOf(page) });
  await api.createInvitation(workspaces[0]!.id, { email }, { client: clientOf(page) });

  const guest = await another(browser, email);
  await openTeam(guest);
  await guest.getByRole("link", { name: "Add your name" }).click();
  await guest.getByLabel("Name", { exact: true }).fill("  Sari  ");
  await guest.getByRole("button", { name: "Save" }).click();
  await expect(guest.getByRole("banner").getByRole("button", { name: "Sari" })).toBeVisible();
  await expectAccessible(guest);

  await guest.getByRole("link", { name: "1 invitation" }).click();
  await expect(guest.getByLabel("Your name")).toBeHidden();
  await guest.getByRole("button", { name: "Accept" }).click();
  await expect(guest).toHaveURL(new RegExp(workspaces[0]!.projects[0]!.id));
  await guest.goto(`/team/${workspaces[0]!.id}`);
  await guest.getByRole("button", { name: "Leave" }).click();
  await guest.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(guest).toHaveURL(/\/projects\//);
  await expect(guest).not.toHaveURL(new RegExp(workspaces[0]!.projects[0]!.id));
  await expect(guest.locator("#main")).toBeFocused();
});
