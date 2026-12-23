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
  await expect(button).toHaveCSS("outline-width", "3px");
});

const openSample = async (page: Page, story = "open") => {
  await page.goto(`/iframe.html?id=screens-sample-report--${story}&viewMode=story`);
  await waitForStory(page);
};

test("the tour runs by keyboard and gives focus back", async ({ page }) => {
  await openSample(page);
  const start = page.getByRole("banner").or(page.locator("header")).getByRole("button");
  await start.focus();
  await page.keyboard.press("Enter");
  const card = page.getByRole("dialog");
  await expect(card).toHaveAccessibleName("Follow what happened");
  await expect(card).toContainText("Step 1 of 4");
  await expect(card.getByRole("button", { name: "Next" })).toBeFocused();
  await expect(card.getByRole("button", { name: "Back" })).toHaveCount(0);

  await page.keyboard.press("ArrowRight");
  await expect(card).toHaveAccessibleName("See what broke");
  // Going back removes the Back button that has the focus.
  await card.getByRole("button", { name: "Back" }).focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAccessibleName("Follow what happened");
  await expect(card.getByRole("button", { name: "Next" })).toBeFocused();

  for (let presses = 0; presses < 6; presses++) {
    await page.keyboard.press("Tab");
    expect(await card.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await card.getByRole("button", { name: "Next" }).focus();
  for (const _ of [2, 3, 4]) await page.keyboard.press("ArrowRight");
  await expect(card).toContainText("Step 4 of 4");
  await card.getByRole("button", { name: "Done" }).press("Enter");
  await expect(card).toBeHidden();
  await expect(start).toBeFocused();
  await expect(page.locator("output")).toHaveText(
    JSON.stringify({ outcome: "completed", lastStep: "confirm" }),
  );
});

test("Esc skips the tour, and a click beside the card does not", async ({ page }) => {
  await openSample(page);
  await page.getByRole("button", { name: "Show me around" }).first().click();
  const card = page.getByRole("dialog");
  await expect(card).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(page.locator("output")).toHaveText(
    JSON.stringify({ outcome: "skipped", lastStep: "timeline" }),
  );
  await expect(page.getByText("New to reports?")).toHaveCount(0);
});

test("the tour leaves out a part that is not on the screen", async ({ page }) => {
  await openSample(page, "needs-a-check");
  await page.getByRole("button", { name: "Show me around" }).first().click();
  const card = page.getByRole("dialog");
  await expect(card).toContainText("Step 1 of 3");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(card).toHaveAccessibleName("QA has the last word");
  await expect(card.getByRole("button", { name: "Done" })).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test(`every tour card fits on a screen of ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSample(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole("button", { name: "Show me around" }).first().click();
    for (let step = 1; step <= 4; step++) {
      await expect(page.getByRole("dialog")).toContainText(`Step ${step} of 4`);
      await expect(page.getByRole("dialog")).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("ArrowRight");
    }
  });
}

test("the timeline speaks the time and picks the event", async ({ page }) => {
  await openSample(page);
  const slider = page.getByRole("slider", { name: "Time in the recording" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /^0:00 of 0:09, Opened/);
  await page.getByRole("button", { name: /Clicked "Apply"/ }).press("Enter");
  await expect(slider).toHaveAttribute("aria-valuetext", /^0:02 of 0:09, Clicked "Apply"/);
  await expect(page.locator("[data-slot=event-list] [aria-current]")).toHaveText(/Clicked "Apply"/);
});

test("QA hides a name and takes it back without losing focus", async ({ page }) => {
  await page.goto("/iframe.html?id=components-report-parts--names&viewMode=story");
  await waitForStory(page);
  await page.getByRole("button", { name: 'Hide the name "Deliver to Rina Putri"' }).press("Enter");
  await expect(page.getByText("Rina Putri")).toHaveCount(0);
  const undo = page.getByRole("button", { name: "Undo hiding the name at 0:01" });
  await expect(undo).toBeFocused();
  await undo.press("Enter");
  await expect(page.getByText('Clicked "Deliver to Rina Putri"')).toBeVisible();
});

test("a message offers Undo", async ({ page }) => {
  await page.goto("/iframe.html?id=components-controls--message&viewMode=story");
  await waitForStory(page);
  await page.getByRole("button", { name: "Hand over for checking" }).click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(undo).toBeHidden();
});
