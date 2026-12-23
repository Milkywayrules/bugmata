/**
 * The whole product in one test: QA captures a bug, an AI accepts it and hands
 * over a fix, QA rejects a bad fix and confirms a good one.
 *
 * Until every part exists, the tests are skipped and say what is missing.
 * Set LOOP_REQUIRED=1, as a release must, to make that a failure.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Handover } from "@usetarsee/contract";
import { By, type WebDriver } from "selenium-webdriver";
import { bugs, type Bug } from "../src/bugs.ts";
import { account, inviteCode, plantedSecrets } from "../src/planted-secrets.ts";
import { createPracticeServer, listen } from "../src/server.ts";
import { button, field, missing, open, settle, type BrowserName } from "./browsers.ts";
import { notReady, startProduct, type Product } from "./product.ts";
import { lacks, leaks } from "./report-check.ts";
import { reproductions } from "./reproduce.ts";

const noEvidence = { kind: "none", reason: "This handover comes from a test" } as const;
const handover = (url: string, note: string): Handover => ({
  commit: "0000001",
  test_url: url,
  note,
  before: noEvidence,
  after: noEvidence,
});

for (const browser of ["chrome", "firefox"] satisfies BrowserName[]) {
  const reason = notReady() ?? missing(browser);
  // A skip is honest while parts are missing. After that, CI must have both browsers.
  const mustRun = process.env.LOOP_REQUIRED === "1" || (process.env.CI && !notReady());

  describe(
    `loop in ${browser}`,
    { concurrency: 1, skip: !mustRun && reason ? reason : false },
    () => {
      let product: Product;
      let driver: WebDriver;
      const servers: ReturnType<typeof createPracticeServer>[] = [];

      const serve = (fixed: ReadonlySet<string>) => {
        const server = createPracticeServer({ fixed });
        servers.push(server);
        return listen(server);
      };

      async function look(url: string, bug: Bug, captured = false) {
        await driver
          .manage()
          .window()
          .setRect(reproductions[bug.id]!.window ?? { width: 1280, height: 900 });
        await driver.get(url + bug.page);
        if (captured) await product.startCapture(driver);
        await reproductions[bug.id]!.steps(driver);
        await settle(driver);
        const result = await reproductions[bug.id]!.result(driver);
        await driver.switchTo().defaultContent();
        return result;
      }
      const capture = (url: string, bug: Bug) => look(url, bug, true);

      async function assertNoLeaks(everything: string) {
        const cookies = await driver.manage().getCookies();
        const sessions = cookies.filter(({ name }) => name.startsWith("practice_session"));
        assert.notEqual(sessions.length, 0);
        const secrets = [
          ...plantedSecrets,
          ...sessions.map(({ value }) => ({ value, where: "a cookie" })),
        ];
        assert.deepEqual(leaks(everything, secrets), []);
      }

      before(async () => {
        if (reason) throw new Error(reason);
        product = await startProduct();
        driver = await open(browser, await product.extension(browser));
        await product.signIn(driver);
      });
      after(async () => {
        await driver?.quit();
        await product?.stop();
        for (const server of servers) {
          server.closeAllConnections();
          server.close();
        }
      });

      test("a bug goes from capture to confirm", async () => {
        const bug = bugs.find(({ id }) => id === "apostrophe-name")!;
        const { whenBroken, whenFixed } = reproductions[bug.id]!;
        const status = async () => (await product.read(id)).report.report.status;

        const broken = await serve(new Set());
        assert.equal(await capture(broken, bug), whenBroken);
        const id = await product.submit(driver, bug);
        const first = await product.read(id);
        assert.equal(first.report.report.status, "open");
        assert.deepEqual(lacks(first, bug), []);
        await assertNoLeaks(first.everything);

        await product.accept(id);
        assert.equal(await status(), "in_progress");

        // The first fix does not work, so QA sends it back.
        await product.handOver(id, handover(broken, "First try"));
        assert.equal(await status(), "fix_ready");
        assert.equal(await look(broken, bug), whenBroken);
        await product.stillBroken(driver, id, "It still happens");
        assert.equal(await status(), "open");

        // The second one works, and only a person can say so.
        const repaired = await serve(new Set([bug.id]));
        await product.accept(id);
        await product.handOver(id, handover(repaired, "Second try"));
        assert.equal(await product.confirmAsAi(id), false);
        assert.equal(await status(), "fix_ready");
        assert.equal(await look(repaired, bug), whenFixed);
        await product.confirm(driver, id);
        assert.equal(await status(), "confirmed");
      });

      for (const bug of bugs) {
        test(`the report about ${bug.id} holds what a fixer needs and nothing private`, async () => {
          assert.equal(
            await capture(await serve(new Set()), bug),
            reproductions[bug.id]!.whenBroken,
          );
          const full = await product.read(await product.submit(driver, bug));
          assert.deepEqual(lacks(full, bug), []);
          await assertNoLeaks(full.everything);
        });
      }

      test("signing in during a capture leaks nothing", async () => {
        const url = await serve(new Set());
        await driver.get(`${url}/sign-in?invite=${inviteCode}`);
        await product.startCapture(driver);
        await driver.findElement(field("Email")).sendKeys(account.email);
        await driver.findElement(field("Password")).sendKeys(account.password);
        await driver.findElement(button("Sign in")).click();
        await settle(driver);
        assert.match(
          await driver.findElement(By.css("[role=status]")).getText(),
          /You are signed in/,
        );
        const id = await product.submit(driver, {
          title: "Sign-in",
          expected: "None",
          actual: "None",
        });
        await assertNoLeaks((await product.read(id)).everything);
      });
    },
  );
}
