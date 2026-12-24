import { type Browser, expect, type Page } from "@playwright/test";
import * as api from "@bugmata/contract/client";
import { clientOf, expectAccessible, keepWatching, signIn, test } from "./person.ts";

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
  await keepWatching(page);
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
  const waiting = page.getByRole("list", { name: "Waiting for an answer" });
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
  await expect(seen).not.toContainText("@");

  await page.reload();
  await expect(waiting).toBeHidden();
  await page.getByRole("button", { name: "Change role: Budi" }).click();
  // A name proves nothing, so the address says who gets the role.
  await expect(page.getByRole("dialog")).toContainText(email);
  await page.getByRole("dialog").getByLabel("Role").selectOption("Admin");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Change role: Budi" })).toBeFocused();
  await expect(page.getByRole("list", { name: "People" })).toContainText(
    `BudiSigns in as ${email}Admin, checks fixes`,
  );

  // An admin invites members only, and cannot touch the owner.
  await guest.reload();
  await expect(guest.getByLabel("Email")).toBeVisible();
  await expect(guest.getByLabel("Role", { exact: true })).toBeHidden();
  await expect(seen.getByRole("button")).toHaveText(["Leave"]);

  await page.getByRole("button", { name: "Remove: Budi" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("They'll lose access");
  await expect(page.getByRole("alertdialog")).toContainText(email);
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
  // Everyone starts with the same name, so two workspaces would look alike.
  await page.getByLabel("Name of this workspace").fill("Shop");
  await invite.click();
  await expect(page.getByRole("heading", { name: "Team of Shop" })).toBeVisible();
  await expect(page.getByLabel("Name of this workspace")).toBeHidden();
  await expect(page.getByText("The email didn't go out")).toBeVisible();
  await expect(page.getByText(`Ask ${email} to sign in`)).toBeVisible();

  const guest = await another(browser, email, "/invitations");
  await guest.getByRole("button", { name: "Decline" }).click();
  await expect(guest.getByText("No invitations")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Invitations", exact: true })).toBeFocused();

  await page.getByLabel("Email").fill(email);
  await invite.click();
  await expect(page.getByLabel("Email")).toHaveValue("");
  await expect(page.getByText("The email didn't go out")).toBeVisible();
  // Taking it back did not work, and neither did loading the list. So the note still counts.
  let asked = 0;
  await page.route(/invitations/, async (route) => {
    if (route.request().method() === "GET") asked += 1;
    await route.abort();
  });
  await page.getByRole("button", { name: `Cancel invitation for ${email}` }).click();
  // The page gives up on the list after three tries.
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByText("could not be reached").first()).toBeVisible();
  await expect(page.getByText("The email didn't go out")).toBeVisible();
  await page.unroute(/invitations/);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.getByRole("button", { name: `Cancel invitation for ${email}` }).click();
  await expect(page.getByText("The email didn't go out")).toBeHidden();
  await page.unroute("**/invitations");
  await page.getByLabel("Email").fill(email);
  await invite.click();
  await expect(page.getByText("The email didn't go out")).toBeHidden();
  await page.getByRole("button", { name: `Cancel invitation for ${email}` }).click();
  await expect(page.getByRole("heading", { name: "Invite someone" })).toBeFocused();
  await expect(page.getByText("Waiting for an answer")).toBeHidden();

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
  await page.getByLabel("Name of this workspace").fill("Shop");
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

/** Lets a guest into the workspace of this page through the API, with a name. */
async function join(page: Page, guest: Page, name: string, role: "admin" | "member" = "member") {
  const client = clientOf(guest);
  const { person } = await api.getMe({ client });
  const { workspaces } = await api.getMe({ client: clientOf(page) });
  const workspace = workspaces[0]!.id;
  const { id } = await api.createInvitation(
    workspace,
    { email: person.email, role },
    { client: clientOf(page) },
  );
  await api.acceptInvitation(id, { client });
  const saved = await guest.request.post("/api/auth/update-user", {
    data: { name },
    headers: { origin: new URL(guest.url()).origin },
  });
  expect(saved.status()).toBe(200);
  return { workspace, member: person.id };
}

test("a role that somebody else gave meanwhile stays, also when this page is old", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const guest = await another(browser, newEmail());
  const { workspace, member } = await join(page, guest, "Budi");
  await page.goto(`/team/${workspace}`);
  const change = page.getByRole("button", { name: "Change role: Budi" });
  await change.click();
  await api.updateMember(workspace, member, { role: "admin" }, { client });
  await page.getByRole("dialog").getByRole("checkbox").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(change).toBeFocused();
  await expect(page.getByRole("list", { name: "People" })).toContainText("Admin, checks fixes");

  // Nothing changed, so nothing is sent.
  let sent = 0;
  await page.route("**/members/*", (route) => {
    sent += 1;
    return route.continue();
  });
  await change.click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(change).toBeFocused();
  expect(sent).toBe(0);

  // A dialog stays until its answer is there, so that nobody misses a refusal.
  await page.getByRole("button", { name: "Remove: Budi" }).click();
  await api.removeMember(workspace, member, { client });
  const slow = Promise.withResolvers<void>();
  await page.route("**/members/*", async (route) => {
    await slow.promise;
    await route.continue();
  });
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await page.keyboard.press("Escape");
  slow.resolve();
  await expect(dialog.getByRole("alert")).toContainText("no such member");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("list", { name: "People" })).not.toContainText("Budi");
  await expect(page.getByRole("heading", { name: "People" })).toBeFocused();
});

test("a page follows when somebody loses their role or their place", async ({ page, browser }) => {
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const guest = await another(browser, newEmail());
  const { workspace, member } = await join(page, guest, "Budi", "admin");
  await api.renameWorkspace(workspace, { name: "Shop" }, { client });
  await guest.goto(`/team/${workspace}`);
  await guest.getByLabel("Email").fill(newEmail());
  await api.updateMember(workspace, member, { role: "member" }, { client });
  await guest.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(guest.getByText("Only an owner or admin can invite people").first()).toBeVisible();
  await expect(guest.getByLabel("Email")).toBeHidden();
  await expect(guest.getByRole("button", { name: "Rename" })).toBeHidden();
  await expect(guest.getByRole("heading", { name: "Team of Shop" })).toBeFocused();

  await guest.getByRole("button", { name: "Leave" }).click();
  await api.removeMember(workspace, member, { client });
  await guest.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(guest.getByText("There's nothing here")).toBeVisible();
  await expect(guest.getByRole("navigation", { name: "Projects" })).not.toContainText("Shop");
  await expect(guest.getByRole("heading", { name: "There's nothing here" })).toBeFocused();
});

test("a lost connection keeps the page and what was typed", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  await openTeam(page);
  const workspace = page.getByLabel("Name of this workspace");
  const invite = page.getByRole("button", { name: "Invite", exact: true });
  await page.getByLabel("Email").fill(email);
  await workspace.fill(" My  workspace ");
  await invite.click();
  await expect(page.getByRole("alert")).toContainText("its own name first");
  await workspace.fill("Shop");
  await page.route("**/api/**", (route) => route.abort());
  await invite.click();
  // The page asks three times before it gives up.
  await expect(page.getByRole("button", { name: "Sending…" })).toBeVisible();
  await expect(invite).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByRole("alert").first()).toContainText("could not be reached");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(workspace).toHaveValue("Shop");
  await page.unroute("**/api/**");
  await invite.click();
  await expect(page.getByText("Invitation sent")).toBeVisible();
});

test("coming back to the tab also shows a new role", async ({ page, browser }) => {
  await page.goto("/");
  await signIn(page);
  const guest = await another(browser, newEmail());
  const { workspace, member } = await join(page, guest, "Budi");
  await guest.goto(`/team/${workspace}`);
  await expect(guest.getByRole("button", { name: "Leave" })).toBeVisible();
  await api.updateMember(workspace, member, { role: "admin" }, { client: clientOf(page) });
  await guest.evaluate(() => {
    const later = Date.now() + 120_000;
    Date.now = () => later;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(guest.getByLabel("Email")).toBeVisible();
});

test("a new owner sees addresses, also when the list just came", async ({ page, browser }) => {
  await page.goto("/");
  await signIn(page);
  const guest = await another(browser, newEmail());
  const { workspace, member } = await join(page, guest, "Budi");
  await api.renameWorkspace(workspace, { name: "Shop" }, { client: clientOf(page) });
  const laterBy = (seconds: number) =>
    guest.evaluate((more) => {
      const now = Date.now() + more * 1000;
      Date.now = () => now;
    }, seconds);
  // The page knows who is here for 60 seconds, and got the list of people 40 seconds later.
  await guest.goto("/settings");
  const menu = guest.getByRole("button", { name: "Budi" });
  await expect(menu).toBeVisible();
  await laterBy(40);
  await menu.click();
  await guest.getByRole("menuitem", { name: "Team of Shop" }).click();
  const people = guest.getByRole("list", { name: "People" });
  await expect(people).toContainText("You");
  await expect(people).not.toContainText("@");
  await api.updateMember(workspace, member, { role: "owner" }, { client: clientOf(page) });
  await laterBy(30);
  await guest.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(people).toContainText("Signs in as");
});

test("an invitation that is already gone says so and keeps the focus", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const { workspaces } = await api.getMe({ client });
  const workspace = workspaces[0]!.id;
  const invite = () => api.createInvitation(workspace, { email }, { client });
  const first = await invite();
  const guest = await another(browser, email, "/invitations");
  await guest.getByLabel("Your name").fill("Budi");
  await openTeam(page);
  const takeBack = page.getByRole("button", { name: `Cancel invitation for ${email}` });
  await expect(takeBack).toBeVisible();
  await api.revokeInvitation(workspace, first.id, { client });
  await guest.getByRole("button", { name: "Accept" }).click();
  await expect(guest.getByRole("alert")).toContainText("no such invitation");
  await expect(guest.getByRole("heading", { name: "Invitations", exact: true })).toBeFocused();
  // The name counts all the same.
  await expect(guest.getByRole("banner").getByRole("button", { name: "Budi" })).toBeVisible();

  await takeBack.click();
  await expect(page.getByText("That didn't work").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Invite someone" })).toBeFocused();
});

test("joining and leaving count when the next question gets no answer", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const { workspaces } = await api.getMe({ client });
  const workspace = workspaces[0]!.id;
  await api.renameWorkspace(workspace, { name: "Shop" }, { client });
  await api.createInvitation(workspace, { email }, { client });
  const guest = await another(browser, email, "/invitations");
  await guest.getByLabel("Your name").fill("Budi");
  const breakMe = () =>
    guest.route("**/api/v1/me", (route) => route.fulfill({ status: 404, json: {} }));
  const accepted = guest.waitForResponse("**/accept");
  await guest.route("**/accept", async (route) => {
    const answer = await route.fetch();
    await breakMe();
    await route.fulfill({ response: answer });
  });
  await guest.getByRole("button", { name: "Accept" }).click();
  await accepted;
  await expect(guest.getByText("You're on the team now")).toBeVisible();
  await expect(guest.getByText("This page didn't load")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Try again" })).toBeFocused();
  await guest.unroute("**/api/v1/me");
  await guest.getByRole("button", { name: "Try again" }).click();
  await expect(guest.getByRole("heading", { name: "Team of Shop" })).toBeVisible();

  await guest.getByRole("button", { name: "Leave" }).click();
  await breakMe();
  await guest.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click();
  await expect(guest.getByText("You left the workspace")).toBeVisible();
  await expect(guest.getByText("This page didn't load")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Try again" })).toBeFocused();
  await expect(guest.getByRole("alertdialog")).toBeHidden();
});

test("a new role keeps the page and what was typed", async ({ page, browser }) => {
  const email = newEmail();
  await page.goto("/");
  await signIn(page);
  const client = clientOf(page);
  const { workspaces } = await api.getMe({ client });
  const workspace = workspaces[0]!.id;
  await api.renameWorkspace(workspace, { name: "Shop" }, { client });
  await api.createInvitation(workspace, { email }, { client });
  const guest = await another(browser, email);
  const theirs = clientOf(guest);
  const { invitations } = await api.listReceivedInvitations({ client: theirs });
  await api.acceptInvitation(invitations[0]!.id, { client: theirs });
  const { members } = await api.listMembers(workspace, { client });
  const id = members.find((member) => member.email === email)!.id;
  await guest.goto(`/team/${workspace}`);
  const people = guest.getByRole("list", { name: "People" });
  await expect(people).not.toContainText("@");

  /** Comes back to the tab after a while. */
  let minutes = 0;
  const comeBack = async () => {
    minutes += 2;
    await guest.evaluate((later) => {
      const now = Date.now() + later * 60_000;
      Date.now = () => now;
      window.dispatchEvent(new Event("visibilitychange"));
    }, minutes);
  };
  // The list does not load. Without addresses, only the buttons for oneself are there.
  let asked = 0;
  let offline = true;
  await guest.route("**/members", async (route) => {
    asked += 1;
    await (offline ? route.abort() : route.continue());
  });
  await api.updateMember(workspace, id, { role: "admin" }, { client });
  await comeBack();
  const field = guest.getByLabel("Email");
  await field.fill("typed@example.test");
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await expect(field).toHaveValue("typed@example.test");
  await expect(field).toBeFocused();
  await expect(people.getByRole("button")).toHaveText(["Change role", "Leave"]);

  offline = false;
  await api.updateMember(workspace, id, { role: "owner" }, { client });
  await comeBack();
  await expect(people).toContainText("Signs in as");
  await expect(field).toHaveValue("typed@example.test");
  await expect(field).toBeFocused();
  await expect(people.getByRole("button", { name: /^Change role/ })).toHaveCount(2);
  await people
    .getByRole("button", { name: /^Change role/ })
    .first()
    .click();
  const dialog = guest.getByRole("dialog");
  await expect(dialog).toContainText("Signs in as");

  // The addresses go away with the right to see them, also when nothing loads.
  offline = true;
  await api.updateMember(workspace, id, { role: "member" }, { client });
  await comeBack();
  await expect(guest.getByText("Signs in as")).toHaveCount(0);
});
