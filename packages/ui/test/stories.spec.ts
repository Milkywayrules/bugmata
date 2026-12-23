import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

interface Entry {
  id: string;
  title: string;
  name: string;
  type: string;
}
const index = new URL("../storybook-static/index.json", import.meta.url);
const { entries } = JSON.parse(readFileSync(index, "utf8")) as { entries: Record<string, Entry> };
const stories = Object.values(entries).filter((entry) => entry.type === "story");

/** Waits until the story and its open popups are drawn, not only its page. */
const waitForStory = (page: Page) =>
  page.waitForFunction(() => {
    const { __STORYBOOK_PREVIEW__: preview } = window as unknown as {
      __STORYBOOK_PREVIEW__?: { currentRender?: { phase?: string } };
    };
    return ["completed", "finished"].includes(preview?.currentRender?.phase ?? "");
  });

test.describe.configure({ mode: "parallel" });

for (const story of stories) {
  for (const theme of ["light", "dark"]) {
    test(`${story.title}, ${story.name}, ${theme}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(
        `/iframe.html?id=${story.id}&viewMode=story&globals=theme:${theme};a11y.manual:!true`,
      );
      await waitForStory(page);
      await page.evaluate(() => document.fonts.ready);
      const { violations } = await new AxeBuilder({ page })
        // Base UI catches focus with hidden, focusable guards around open popups.
        .exclude("[data-base-ui-focus-guard]")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        violations.map((v) => [v.id, v.nodes.map((n) => [n.target.join(" "), n.failureSummary])]),
      ).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test("a dialog opens, closes and returns focus by keyboard", async ({ page }) => {
  await page.goto("/iframe.html?id=components-dialog--closed&viewMode=story");
  await waitForStory(page);
  const trigger = page.getByRole("button", { name: "Hand over" });
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Hand over the fix" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("keyboard focus is visible", async ({ page }) => {
  await page.goto("/iframe.html?id=components-button--main&viewMode=story");
  await waitForStory(page);
  await page.keyboard.press("Tab");
  const button = page.getByRole("button");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-width", "2px");
});
