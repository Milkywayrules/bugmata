/**
 * The whole product in one test: QA captures a bug, an AI accepts it and hands
 * over a fix, QA rejects a bad fix and confirms a good one. QA records the
 * practice app with our extension.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Handover } from "@bugmata/contract";
import { By, type WebDriver } from "selenium-webdriver";
import { bugs, type Bug } from "../src/bugs.ts";
import { account, inviteCode, plantedSecrets } from "../src/planted-secrets.ts";
import { createPracticeServer, listen } from "../src/server.ts";
import { button, field, missing, open, settle, type BrowserName } from "./browsers.ts";
import { type Person, type Product, startProduct } from "./product.ts";
import { recorderFor, type Words } from "./recorder.ts";
import { lacks, leaks } from "./report-check.ts";
import { reproductions } from "./reproduce.ts";

const noEvidence = { kind: "none", reason: "This handover comes from a test" } as const;
const handover = (url: string, note: string): Handover => ({
  commit: "0000001",
  test_url: new URL(url).href,
  note,
  before: noEvidence,
  after: noEvidence,
});

// Both browsers share one product. It does not start when everything is skipped.
let product: Promise<Product> | undefined;
after(async () => (await product?.catch(() => undefined))?.stop());

for (const browser of ["chrome", "firefox"] satisfies BrowserName[]) {
  loop(browser);
}

function loop(browser: BrowserName) {
  const recorder = recorderFor(browser);
  const reason = missing(browser);
  // CI must have both browsers.
  const mustRun = Boolean(process.env.CI);

  describe(
    `loop in ${browser}`,
    { concurrency: 1, skip: !mustRun && reason ? reason : false },
    () => {
      let person: Person;
      let driver: WebDriver;
      const servers: ReturnType<typeof createPracticeServer>[] = [];
      const submit = (words: Words) => recorder.submit(driver, words);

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
        // The page around the card form has no requests of its own to wait for.
        if (!bug.evidence.insideFrame) await settle(driver);
        if (captured) await recorder.start(driver);
        await reproductions[bug.id]!.steps(driver);
        await settle(driver);
        const result = await reproductions[bug.id]!.result(driver);
        await driver.switchTo().defaultContent();
        return result;
      }
      const capture = (url: string, bug: Bug) => look(url, bug, true);

      async function assertNoLeaks(everything: string) {
        const cookies = await driver.manage().getCookies();
        const sessions = cookies.filter((cookie) => cookie.name.startsWith("practice_session"));
        assert.notEqual(sessions.length, 0);
        const secrets = [
          ...plantedSecrets,
          ...sessions.map(({ value }) => ({ value, where: "a cookie" })),
        ];
        assert.deepEqual(leaks(everything, secrets), []);
      }

      before(async () => {
        if (reason) throw new Error(reason);
        driver = await open(browser, recorder.extension);
        product ??= startProduct();
        person = await (await product).signIn(driver);
        await recorder.connect(driver, person);
      });
      after(async () => {
        await driver?.quit();
        for (const server of servers) {
          server.closeAllConnections();
          server.close();
        }
      });

      test("a bug goes from capture to confirm", async () => {
        const bug = bugs.find(({ id }) => id === "apostrophe-name")!;
        const { whenBroken, whenFixed } = reproductions[bug.id]!;
        const status = async () => (await person.read(id)).report.report.status;

        const broken = await serve(new Set());
        assert.equal(await capture(broken, bug), whenBroken);
        const id = await submit(bug);
        const first = await person.read(id);
        assert.equal(first.report.report.status, "open");
        assert.deepEqual(lacks(first, bug), []);
        await assertNoLeaks(first.everything);

        await person.accept(id);
        assert.equal(await status(), "in_progress");

        // The first fix does not work, so QA sends it back.
        await person.handOver(id, handover(broken, "First try"));
        assert.equal(await status(), "fix_ready");
        assert.equal(await look(broken, bug), whenBroken);
        await person.stillBroken(id, 1, "It still happens");
        assert.equal(await status(), "open");
        const [attempt] = (await person.read(id)).report.untrusted.attempts;
        assert.deepEqual(attempt?.handover, handover(broken, "First try"));
        assert.equal(attempt.verdict?.result, "still_broken");
        assert.equal(attempt.verdict.note, "It still happens");

        // The second one works, and only a person can say so.
        const repaired = await serve(new Set([bug.id]));
        await person.accept(id);
        await person.handOver(id, handover(repaired, "Second try"));
        assert.equal(await person.confirmAsAi(id, 2), "not_allowed");
        assert.equal(await status(), "fix_ready");
        assert.equal(await look(repaired, bug), whenFixed);
        await person.confirm(id);
        assert.equal(await status(), "confirmed");
        const { attempts } = (await person.read(id)).report.untrusted;
        assert.equal(attempts.length, 2);
        assert.deepEqual(attempts[1]?.handover, handover(repaired, "Second try"));
      });

      for (const bug of bugs) {
        test(`the report about ${bug.id} holds what a fixer needs and nothing private`, async () => {
          assert.equal(
            await capture(await serve(new Set()), bug),
            reproductions[bug.id]!.whenBroken,
          );
          const full = await person.read(await submit(bug));
          const { steps, network, logs } = full;
          // Without this, nobody can tell later whether one entry or all of them were lost.
          const got = { steps, requests: network.length, logs: logs.length };
          const lost = lacks(full, bug);
          assert.deepEqual(lost, [], `${lost.join("\n")}\nThe report has ${JSON.stringify(got)}`);
          await assertNoLeaks(full.everything);
        });
      }

      test("signing in during a capture leaks nothing", async () => {
        const url = await serve(new Set());
        await driver.get(`${url}/sign-in?invite=${inviteCode}`);
        await recorder.start(driver);
        await driver.findElement(field("Email")).sendKeys(account.email);
        await driver.findElement(field("Password")).sendKeys(account.password);
        await driver.findElement(button("Sign in")).click();
        await settle(driver);
        assert.match(
          await driver.findElement(By.css("[role=status]")).getText(),
          /You are signed in/,
        );
        const id = await submit({
          title: "Sign-in",
          expected: "None",
          actual: "None",
        });
        const full = await person.read(id);
        // An empty report leaks nothing either.
        assert.deepEqual(
          full.steps.map(({ action }) => action),
          ["type", "type", "click"],
        );
        await assertNoLeaks(full.everything);
      });
    },
  );
}
