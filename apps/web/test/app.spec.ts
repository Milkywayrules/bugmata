import { expect, type Page, test } from "@playwright/test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import { clientOf, expectAccessible, signIn } from "./person.ts";

const projectOf = (page: Page) => /projects\/([^/?]+)/.exec(page.url())![1]!;

async function newReport(page: Page, title = "Total is wrong") {
  return api.createReport(
    projectOf(page),
    {
      title,
      expected: "The total is zero",
      actual: "The discount stays",
      capture: { ...sampleCapture, client_id: crypto.randomUUID() } as api.Capture,
    },
    { client: clientOf(page) },
  );
}

test("a new person signs in, sees an empty project and signs out", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
  await expectAccessible(page);
  await signIn(page);
  await expect(page.getByText("No reports yet")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: /@example.test/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("a wrong code says so and lets the person try again", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${crypto.randomUUID()}@example.test`);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("Code").fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("wrong or too old");
  await expect(page.getByLabel("Code")).toHaveAttribute("aria-invalid", "true");
});

test("sign-in goes back to the page that was asked for, but never to another site", async ({
  page,
}) => {
  await page.goto("/reports/rep_unknown");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "There is nothing here" })).toBeVisible();

  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
    await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(/localhost:\d+\/projects\//);
  }
});

test("QA rejects a fix, then confirms the next one", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const { report } = await newReport(page);
  const { secret } = await api.createToken(
    projectOf(page),
    { name: "AI", scopes: ["reports:read", "reports:work"] },
    { client: clientOf(page) },
  );
  const ai = clientOf(page, secret);
  const none = { kind: "none" as const, reason: "Not possible in this test" };
  const fix = async (note: string) => {
    await api.actOnReport(report.id, { action: "accept" }, { client: ai });
    const handover = { commit: "abc1234", note, before: none, after: none };
    await api.actOnReport(report.id, { action: "hand_over", handover }, { client: ai });
  };

  await page.reload();
  await page.getByRole("link", { name: "Total is wrong" }).click();
  await expect(page.getByText("TypeError: discount is undefined")).toBeVisible();
  await expectAccessible(page);

  await fix("First try");
  await page.reload();
  await page.getByRole("button", { name: "Still broken" }).click();
  await page.getByLabel("What did you see?").fill("Same total");
  await expectAccessible(page);
  await page.getByRole("dialog").getByRole("button", { name: "Still broken" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Same total")).toBeVisible();

  await fix("Second try");
  await page.reload();
  await page.getByRole("button", { name: "Fixed" }).click();
  await expect(page.getByText("Confirmed", { exact: true })).toBeVisible();
});

test("text from a page or a person is never run", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const attack = `<img src=x onerror="document.title='hacked'">`;
  const { report } = await newReport(page, attack);
  await page.goto(`/reports/${report.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(attack);
  await expect(page).toHaveTitle("usetarsee");
});
