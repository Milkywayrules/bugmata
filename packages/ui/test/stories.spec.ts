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
  const start = page.locator("header").getByRole("button");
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

test("the offer starts the tour, and focus has a place to go when the offer is gone", async ({
  page,
}) => {
  await openSample(page);
  await page.getByRole("region", { name: "New to reports?" }).getByRole("button").last().click();
  const card = page.getByRole("dialog");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Next" })).toBeFocused();
  // A click beside the card neither closes it nor takes the arrow keys away.
  await page.mouse.click(5, 5);
  await page.keyboard.press("ArrowRight");
  await expect(card).toContainText("Step 2 of 4");
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(page.locator("output")).toHaveText(
    JSON.stringify({ outcome: "skipped", lastStep: "events" }),
  );
  await expect(page.getByText("New to reports?")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show me around" })).toBeFocused();
});

test("the tour runs with the mouse, and Skip ends it", async ({ page }) => {
  await openSample(page);
  await page.locator("header").getByRole("button").click();
  const card = page.getByRole("dialog");
  await card.getByRole("button", { name: "Next" }).click();
  await expect(card).toContainText("Step 2 of 4");
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card).toContainText("Step 1 of 4");
  await card.getByRole("button", { name: "Skip" }).click();
  await expect(card).toBeHidden();
  await expect(page.locator("output")).toContainText("skipped");
});

test("holding an arrow key moves one step", async ({ page }) => {
  await openSample(page);
  await page.locator("header").getByRole("button").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  for (let repeats = 0; repeats < 5; repeats++) await page.keyboard.down("ArrowRight");
  await expect(page.getByRole("dialog")).toContainText("Step 2 of 4");
});

test("holding Enter moves one step", async ({ page }) => {
  await openSample(page);
  await page.locator("header").getByRole("button").click();
  const next = page.getByRole("dialog").getByRole("button", { name: "Next" });
  await expect(next).toBeFocused();
  for (let repeats = 0; repeats < 6; repeats++) await page.keyboard.down("Enter");
  await expect(page.getByRole("dialog")).toContainText("Step 2 of 4");
});

test("a tour with nothing to show ends as unavailable", async ({ page }) => {
  await page.goto("/iframe.html?id=components-tour--nothing-to-show&viewMode=story");
  await waitForStory(page);
  await page.getByRole("button").click();
  await expect(page.locator("output")).toHaveText("unavailable");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const theme of ["light", "dark"]) {
  test(`an open tour is accessible, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(
      `/iframe.html?id=components-tour--one-step&viewMode=story&globals=theme:${theme};a11y.manual:!true`,
    );
    await waitForStory(page);
    await page.getByRole("button").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .exclude("[data-base-ui-focus-guard]")
      .analyze();
    expect(violations.map((violation) => violation.id)).toEqual([]);
  });
}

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

for (const [width, height] of [
  [320, 640],
  [390, 720],
  [1280, 720],
] as const) {
  test(`every tour card fits at ${width} x ${height} and shows its part`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSample(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.locator("header").getByRole("button").click();
    for (const [at, part] of ["timeline", "events", "fix", "confirm"].entries()) {
      const card = page.getByRole("dialog");
      await expect(card).toContainText(`Step ${at + 1} of 4`);
      await expect(card).toBeInViewport({ ratio: 1 });
      const boxOf = async (selector: string) => (await page.locator(selector).boundingBox())!;
      // Lines that scroll into view get their real height a frame later.
      await expect
        .poll(async () => {
          const light = await boxOf("[data-slot=tour-highlight]");
          const target = await boxOf(`[data-tour=${part}]`);
          return (
            Math.abs(light.y - target.y + 6) < 1 && Math.abs(light.height - target.height - 12) < 1
          );
        })
        .toBe(true);
      const cardBox = await boxOf("[data-slot=tour-card]");
      const partBox = await boxOf(`[data-tour=${part}]`);
      const apart =
        cardBox.y >= partBox.y + partBox.height ||
        cardBox.y + cardBox.height <= partBox.y ||
        cardBox.x + cardBox.width <= partBox.x;
      // The event list is taller than a phone, so there the card covers some of it.
      if (part !== "events") expect(apart, part).toBe(true);
      else expect(partBox.y, "its start stays in view").toBeLessThan(cardBox.y - 40);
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
  // Scrolling reads well without a name, but QA still has to see the one that is sent.
  await expect(page.getByText('Scrolled: "Orders of Sari"')).toBeVisible();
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
  await page.getByRole("button", { name: "Assign a teammate" }).click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(undo).toBeHidden();
});
