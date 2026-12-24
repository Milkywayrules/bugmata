import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test as base } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";

export const MAIL_FOLDER = `${tmpdir()}/usetarsee-web-test-mail`;

/**
 * Playwright watches requests only while a page has a route. Chrome can lose a
 * request that starts at the moment the last route goes away, and the page then
 * waits for ever. This route stays, as long as nobody calls `unrouteAll`.
 */
export const keepWatching = (page: Page) =>
  page.route("**/keeps-watching", (route) => route.abort());

/** Use this one instead of Playwright's own, and `keepWatching` for a page that a test opens. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await keepWatching(page);
    await use(page);
  },
});

const mailFor = (email: string) => `${MAIL_FOLDER}/${encodeURIComponent(email)}.json`;

export async function codeFor(email: string): Promise<string> {
  const { text } = JSON.parse(await readFile(mailFor(email), "utf8")) as { text: string };
  return /\d{6}/.exec(text)![0];
}

/** Signs in through the page, like a person who reads the code in their mail. */
export async function signIn(
  page: Page,
  email = `${crypto.randomUUID()}@example.test`,
  /** What the page after the sign-in shows. */
  arrived = page.getByRole("navigation", { name: "Projects" }),
) {
  await rm(mailFor(email), { force: true });
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByLabel("Code")).toBeFocused();
  await page.getByLabel("Code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(arrived).toBeVisible();
}

/** Calls the API as the person on this page, or with a token. */
export function clientOf(page: Page, token?: string): api.ClientSettings {
  const origin = new URL(page.url()).origin;
  return {
    server: origin,
    token,
    fetch: async (url, init) => {
      const headers = Object.fromEntries(new Headers(init.headers));
      const answer = await page.request.fetch(url, {
        method: init.method,
        headers: { ...headers, origin },
        data: init.body as string | undefined,
      });
      return new Response(await answer.text(), { status: answer.status() });
    },
  };
}

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .exclude("[data-base-ui-focus-guard]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    violations.map((found) => [found.id, found.nodes.map((node) => node.failureSummary)]),
  ).toEqual([]);
}

export const projectOf = (page: Page) => /projects\/([^/?]+)/.exec(page.url())![1]!;

export async function newReport(page: Page, title = "Total is wrong", more: object = {}) {
  return api.createReport(
    projectOf(page),
    {
      title,
      expected: "The total is zero",
      actual: "The discount stays",
      capture: { ...sampleCapture, ...more, client_id: crypto.randomUUID() } as api.Capture,
    },
    { client: clientOf(page) },
  );
}

/** An AI with a token, that hands over a fix. */
export async function newFixer(page: Page, reportId: string) {
  const { secret } = await api.createToken(
    projectOf(page),
    { name: "AI", scopes: ["reports:read", "reports:work"] },
    { client: clientOf(page) },
  );
  const client = clientOf(page, secret);
  const none = { kind: "none" as const, reason: "Not possible in this test" };
  const act = (action: api.Action) => api.actOnReport(reportId, action, { client });
  const fix = async (note: string) => {
    await act({ action: "accept" });
    const handover = { commit: "abc1234", note, before: none, after: none };
    await act({ action: "hand_over", handover });
  };
  return { act, fix };
}
