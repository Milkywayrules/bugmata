/** Shows that every bug is real, and that switching it off removes it and nothing else. */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { WebDriver } from "selenium-webdriver";
import { bugIds, bugs, type Bug } from "../src/bugs.ts";
import { createPracticeServer, listen, type SeenRequest } from "../src/server.ts";
import { missing, open, settle, type BrowserName } from "./browsers.ts";
import { reproductions } from "./reproduce.ts";

const recordErrors = `
  window.seenErrors = [];
  addEventListener("error", (event) => seenErrors.push(event.error?.name));
  addEventListener("unhandledrejection", (event) => seenErrors.push(event.reason?.name));`;

async function play(driver: WebDriver, bug: Bug, fixed: ReadonlySet<string>) {
  const requests: SeenRequest[] = [];
  const server = createPracticeServer({ fixed, onRequest: (request) => requests.push(request) });
  const url = await listen(server);
  const reproduction = reproductions[bug.id]!;
  try {
    await driver
      .manage()
      .window()
      .setRect(reproduction.window ?? { width: 1280, height: 900 });
    await driver.get(url + bug.page);
    // The page around the card form has no requests of its own to wait for.
    if (!bug.evidence.insideFrame) await settle(driver);
    await driver.executeScript(recordErrors);
    // A capture starts on the open page, so what the page loaded before does not count.
    requests.length = 0;
    await reproduction.steps(driver);
    await settle(driver);
    const errors = async () =>
      (await driver.executeScript<string[] | null>("return window.seenErrors ?? null")) ?? [];
    // The browser reports a rejection a moment after the click that caused it.
    if (bug.evidence.error && !fixed.has(bug.id)) {
      await driver.wait(async () => (await errors()).length > 0, 5_000, "no error was reported");
    }
    return { result: await reproduction.result(driver), errors: await errors(), requests };
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test("every bug has a reproduction", () => {
  assert.deepEqual(Object.keys(reproductions).toSorted(), [...bugIds].toSorted());
});

describe("known bugs", { concurrency: true }, () => {
  for (const browser of ["chrome", "firefox"] satisfies BrowserName[]) {
    const reason = missing(browser);
    if (reason && process.env.CI) throw new Error(reason);

    describe(browser, { concurrency: 1, skip: reason ?? false }, () => {
      let driver: WebDriver;
      before(async () => {
        driver = await open(browser);
      });
      after(() => driver?.quit());

      for (const bug of bugs) {
        const { whenBroken, whenFixed } = reproductions[bug.id]!;

        test(`${bug.id} happens when every bug is present`, async () => {
          const { result, errors, requests } = await play(driver, bug, new Set());
          assert.equal(result, whenBroken);
          for (const { method, path, status, times } of bug.evidence.requests ?? []) {
            const matching = requests.filter(
              (r) => r.method === method && r.path === path && r.status === status,
            );
            assert.ok(
              matching.length >= times,
              `expected ${times} times ${method} ${path} ${status}, saw ${matching.length}`,
            );
          }
          assert.deepEqual(errors, bug.evidence.error ? [bug.evidence.error] : []);
        });

        test(`${bug.id} is gone when only it is fixed`, async () => {
          const { result, errors } = await play(driver, bug, new Set([bug.id]));
          assert.equal(result, whenFixed);
          assert.deepEqual(errors, []);
        });

        test(`${bug.id} stays when only the others are fixed`, async () => {
          const others = new Set([...bugIds].filter((id) => id !== bug.id));
          assert.equal((await play(driver, bug, others)).result, whenBroken);
        });
      }
    });
  }
});
