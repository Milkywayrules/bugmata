import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import * as api from "@usetarsee/contract/client";

export const MAIL_FOLDER = `${tmpdir()}/usetarsee-web-test-mail`;

const mailFor = (email: string) => `${MAIL_FOLDER}/${encodeURIComponent(email)}.json`;

export async function codeFor(email: string): Promise<string> {
  const { text } = JSON.parse(await readFile(mailFor(email), "utf8")) as { text: string };
  return /\d{6}/.exec(text)![0];
}

/** Signs in through the page, like a person who reads the code in their mail. */
export async function signIn(page: Page, email = `${crypto.randomUUID()}@example.test`) {
  await rm(mailFor(email), { force: true });
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByLabel("Code")).toBeFocused();
  await page.getByLabel("Code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Projects" })).toBeVisible();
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
