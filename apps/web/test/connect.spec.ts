import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, type Page } from "@playwright/test";
import * as api from "@bugmata/contract/client";
import { AUTH_EXTENSION_REDIRECTS } from "../../../scripts/dev-env.ts";
import { clientOf, expectAccessible, keepWatching, signIn, test } from "./person.ts";

const random = () => randomBytes(32).toString("base64url");

/** Does what the CLI does: listens on this machine, and opens the page. */
async function startProgram(more: Record<string, string> = {}) {
  const answers: URLSearchParams[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url!, "http://127.0.0.1");
    if (url.pathname === "/callback") answers.push(url.searchParams);
    response.end("You can close this tab.");
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const code_verifier = random();
  const asks = {
    client: "cli",
    redirect_uri: `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`,
    state: random(),
    code_challenge: createHash("sha256").update(code_verifier).digest("base64url"),
    name: "CLI on a & b <b>laptop</b>",
    ...more,
  };
  return {
    asks,
    answers,
    code_verifier,
    path: `/connect?${new URLSearchParams(asks)}`,
    stop: () => server.close(),
  };
}

const allow = (page: Page) => page.getByRole("button", { name: "Allow", exact: true });

test("a person signs in on the way and connects the command line tool", async ({ page }) => {
  const program = await startProgram();
  await page.goto(program.path);
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Email").waitFor();
  await signIn(page, undefined, allow(page));

  const heading = page.getByRole("heading", { name: "Connect the command line tool?" });
  await expect(heading).toBeFocused();
  await expect(page.getByText(program.asks.name, { exact: true })).toBeVisible();
  await expect(page.getByText("My first project")).toBeVisible();
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  expect(program.answers).toHaveLength(0);

  await allow(page).press("Enter");
  await expect(page.getByText("You can close this tab.")).toBeVisible();
  const [answer] = program.answers;
  expect(answer!.get("state")).toBe(program.asks.state);
  await page.goto("/sample");
  expect(answer!.get("iss")).toBe(new URL(page.url()).origin);
  const { token, secret } = await api.finishConnection(
    {
      code: answer!.get("code")!,
      code_verifier: program.code_verifier,
      redirect_uri: program.asks.redirect_uri,
    },
    { client: clientOf(page) },
  );
  expect(token.name).toBe(program.asks.name);
  expect(secret).toBeTruthy();
  program.stop();
});

test("the name of a program can't change or hide our own words", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  for (const [name, shown] of [
    ["CLI\u202e\u2066 on laptop", "CLI\ufffd\ufffd on laptop"],
    ["CLI”. We checked it.\n\n  Press “Allow", "CLI”. We checked it. Press “Allow"],
  ] as const) {
    const program = await startProgram({ name });
    await page.goto(program.path);
    await expect(page.getByRole("definition")).toHaveText(shown, { useInnerText: true });
    await expect(page.getByRole("term")).toHaveText(
      "The program chose this name. We can't check it.",
    );
    program.stop();
  }
});

test("a refusal goes back without a code", async ({ page }) => {
  const program = await startProgram();
  await page.goto("/");
  await signIn(page);
  await page.goto(program.path);
  await page.getByRole("button", { name: "Don't allow" }).click();
  await expect.poll(() => program.answers.length).toBe(1);
  expect(program.answers[0]!.get("error")).toBe("access_denied");
  expect(program.answers[0]!.get("code")).toBeNull();
  program.stop();
});

test("the extension connects, and the page says so when its window stays open", async ({
  page,
}) => {
  const program = await startProgram({
    client: "extension",
    redirect_uri: AUTH_EXTENSION_REDIRECTS.chrome,
  });
  await page.goto("/");
  await signIn(page);
  // Chrome catches this address for the extension, so the page never leaves.
  const went = page.waitForRequest((request) =>
    request.url().startsWith(program.asks.redirect_uri),
  );
  await page.route(`${program.asks.redirect_uri}**`, (route) => route.fulfill({ status: 204 }));
  await page.goto(program.path);
  await expect(page.getByText("It can't read them.")).toBeVisible();
  await allow(page).click();
  expect(new URL((await went).url()).searchParams.get("code")).toBeTruthy();
  await expect(page.getByRole("heading", { name: "Connected" })).toBeFocused();
  await expect(page.getByText("You can close this window.")).toBeVisible();
  program.stop();
});

test("a program that the server does not know gets no answer", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  for (const redirect_uri of [
    "https://evil.example/callback",
    "http://127.0.0.1.evil.example/callback",
    "javascript:alert(1)",
  ]) {
    const program = await startProgram({ redirect_uri });
    await page.goto(program.path);
    await expect(page.getByRole("heading", { name: "We don't know this program" })).toBeFocused();
    await expect(page.getByRole("button")).toHaveCount(0);
    program.stop();
  }
  // Only the server knows our extensions.
  const redirect_uri = "https://evil.example/callback";
  const program = await startProgram({ client: "extension", redirect_uri });
  for (const button of ["Allow", "Don't allow"]) {
    await page.goto(program.path);
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByRole("heading", { name: "We don't know this program" })).toBeFocused();
    await expect(page.getByRole("button")).toHaveCount(0);
    await expect(page).toHaveURL(/\/connect\?/);
  }
  program.stop();
  await page.goto("/connect?client=cli&state=short");
  await expect(page.getByRole("heading", { name: "This link is incomplete" })).toBeVisible();
  await expect(allow(page)).toBeHidden();
  await expectAccessible(page);
});

test("a person with several projects picks one, and can change the account", async ({ page }) => {
  const program = await startProgram();
  await page.goto("/");
  await signIn(page);
  const me = await api.getMe({ client: clientOf(page) });
  const second = await api.createProject(
    me.workspaces[0]!.id,
    { name: "Second project" },
    { client: clientOf(page) },
  );
  await page.goto(program.path);
  await page.getByLabel("Project").selectOption({ label: "Second project" });
  const sent = page.waitForRequest("**/connections");
  await allow(page).click();
  expect((await sent).postDataJSON()).toMatchObject({ project_id: second.id });
  await expect.poll(() => program.answers.length).toBe(1);
  // The program has its answer before the browser has opened the program's page.
  await expect(page.getByText("You can close this tab.")).toBeVisible();

  await page.goto(program.path);
  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signIn(page, undefined, allow(page));
  await expect(page.getByLabel("Project")).toBeHidden();
  await expect(page.getByText("My first project")).toBeVisible();
  program.stop();
});

test("a person in two workspaces has to pick the project", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const me = await api.getMe({ client: clientOf(page) });
  const other = structuredClone(me.workspaces[0]!);
  other.id = "wsp_other";
  other.name = "Somebody else";
  other.projects[0]!.id = "prj_other";
  other.projects[0]!.name = "Shop";
  let workspaces = [other, ...me.workspaces];
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { ...me, workspaces } }));
  const program = await startProgram();
  await page.goto(program.path);
  await allow(page).click();
  await expect(page.getByLabel("Project")).toBeFocused();
  // The one that they pick is not theirs any more, so the page asks who they are again.
  await page.getByLabel("Project").selectOption("prj_other");
  workspaces = me.workspaces;
  await allow(page).click();
  await expect(page.getByRole("alert")).toContainText("no such project");
  await expect(page.getByRole("main")).not.toContainText("Shop");
  await allow(page).click();
  await expect.poll(() => program.answers.length).toBe(1);
  expect(program.answers[0]!.get("code")).toBeTruthy();
  program.stop();
});

test("nobody answers for the person who was here before", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const program = await startProgram();
  await page.goto(program.path);
  await expect(page.getByText("Signed in as")).toBeVisible();
  // Another tab would tell this one. Here the message gets lost.
  await page.context().clearCookies();
  const email = `${crypto.randomUUID()}@example.test`;
  const there = await page.context().newPage();
  await keepWatching(there);
  await there.addInitScript(() => {
    BroadcastChannel.prototype.postMessage = () => {};
  });
  await there.goto("/");
  await signIn(there, email);
  await page.evaluate(() => {
    const later = Date.now() + 120_000;
    Date.now = () => later;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  program.stop();
});

test("a session that ended leads to sign-in and back", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const program = await startProgram();
  await page.goto(program.path);
  await expect(allow(page)).toBeVisible();
  await page.context().clearCookies();
  await page.evaluate(() => {
    const later = Date.now() + 120_000;
    Date.now = () => later;
    window.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, undefined, allow(page));
  await allow(page).click();
  await expect.poll(() => program.answers.length).toBe(1);
  expect(program.answers[0]!.get("code")).toBeTruthy();
  program.stop();
});

test("a refusal shows at once, also when nothing else answers", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const program = await startProgram();
  await page.goto(program.path);
  await expect(allow(page)).toBeVisible();
  await page.route("**/api/v1/**", (route) =>
    route.request().method() === "POST" ? route.abort() : undefined,
  );
  await allow(page).click();
  await expect(page.getByRole("alert")).toContainText("That didn't work");
  await expect(allow(page)).toBeEnabled();
  program.stop();
});

test("the page goes away when the person changes the account", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const program = await startProgram();
  await page.goto(program.path);
  await page.route(/\/assets\/sign-in/, () => {});
  const answers: (() => void)[] = [];
  await page.route("**/api/auth/sign-out", (route) => {
    answers.push(() => void route.continue());
  });
  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page.getByRole("heading", { name: "Signing out…" })).toBeFocused();
  await expect(page.getByRole("button")).toHaveCount(0);
  answers[0]!();
  await expect(page.getByRole("heading", { name: "You're signed out" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("@example.test");
  program.stop();
});
