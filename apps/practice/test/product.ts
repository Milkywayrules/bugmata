/**
 * Everything the loop test does with usetarsee itself goes through this file,
 * so the test does not change when a screen or a command does.
 */
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Handover, LogEntry, NetworkRequest, Report, Step } from "@usetarsee/contract";
import * as api from "@usetarsee/contract/client";
import { By, until, type WebDriver } from "selenium-webdriver";
import { button } from "./browsers.ts";
import type { FullReport } from "./report-check.ts";

// The API takes the next one. Other packages use 4600 to 4607 at the same time.
const PORT = 4610;
const server = `http://localhost:${PORT}`;
const root = fileURLToPath(new URL("../../../", import.meta.url));
const cli = join(root, "packages/cli/dist/cli.js");

/** What a QA person gets by signing in. */
export type Person = {
  projectId: string;
  /** May only create reports, like the extension. */
  sender: api.ClientSettings;
  /** Reads through the CLI. `everything` is the raw text of all its answers about this report. */
  read(id: string): Promise<FullReport & { everything: string }>;
  /** Accepts and hands over through the CLI, as an AI working for this person. */
  accept(id: string): Promise<void>;
  handOver(id: string, handover: Handover): Promise<void>;
  /** Tries to confirm with the AI's token. Returns the refusal, or undefined when it worked. */
  confirmAsAi(id: string, attempt: number): Promise<string | undefined>;
  /** The verdict buttons in the web app. */
  stillBroken(id: string, attempt: number, note: string): Promise<void>;
  confirm(id: string): Promise<void>;
};

export type Product = {
  signIn(driver: WebDriver): Promise<Person>;
  stop(): Promise<void>;
};

/** Starts the built web app, the API and an empty database. */
export async function startProduct(): Promise<Product> {
  for (const path of ["apps/web/dist/index.html", "packages/cli/dist/cli.js"]) {
    if (!existsSync(join(root, path))) throw new Error(`${path} is missing. Run: bun run build`);
  }
  const folder = await mkdtemp(join(tmpdir(), "usetarsee-loop-"));
  const running = spawn("bun", [fileURLToPath(new URL("serve.ts", import.meta.url))], {
    env: { ...process.env, LOOP_PORT: String(PORT), LOOP_MAIL: folder },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let problems = "";
  running.stderr.on("data", (text) => (problems += text));
  const exited = new Promise<void>((resolve) => running.once("close", () => resolve()));

  const stop = async () => {
    running.stdin.end();
    await exited;
    await rm(folder, { recursive: true, force: true });
  };

  const ready = new Promise<true>((resolve) => running.stdout.once("data", () => resolve(true)));
  const late = wait(30_000, undefined, { ref: false });
  if (!(await Promise.race([ready, exited, late]))) {
    await stop();
    throw new Error(`usetarsee did not start. Run: bun scripts/dev-services.ts\n${problems}`);
  }
  return { signIn: (driver) => signIn(driver, folder), stop };
}

async function signIn(driver: WebDriver, folder: string): Promise<Person> {
  const email = `${crypto.randomUUID()}@example.test`;
  const find = (locator: By) => driver.wait(until.elementLocated(locator), 10_000);
  await driver.get(`${server}/sign-in`);
  await find(By.id("email")).sendKeys(email);
  await driver.findElement(button("Send me a code")).click();
  const code = await find(By.id("code"));
  const mail = await readFile(join(folder, `${encodeURIComponent(email)}.json`), "utf8");
  await code.sendKeys(/\d{6}/.exec(JSON.parse(mail).text)![0]);
  await driver.findElement(button("Sign in")).click();
  await find(By.css("nav[aria-label=Projects]"));

  const cookies = await driver.manage().getCookies();
  const cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  const asPerson: api.ClientSettings = {
    server,
    fetch: (url, init) => {
      const headers = new Headers(init.headers);
      headers.set("cookie", cookie);
      headers.set("origin", server);
      return fetch(url, { ...init, headers });
    },
  };
  const me = await api.getMe({ client: asPerson });
  const projectId = me.workspaces[0]!.projects[0]!.id;
  const tokenFor = async (scopes: api.CreateTokenBody["scopes"]) =>
    (await api.createToken(projectId, { name: "Loop test", scopes }, { client: asPerson })).secret;
  const agent = await tokenFor(["reports:read", "reports:work"]);

  const run = async (...args: string[]) => {
    const { stdout } = await promisify(execFile)(process.execPath, [cli, ...args], {
      // Only these, so that a sign-in on this machine is never used.
      env: { HOME: folder, USETARSEE_SERVER: server, USETARSEE_TOKEN: agent },
      maxBuffer: 50_000_000,
    });
    return stdout;
  };

  /** The page with the verdict buttons, through the link on the report as QA does it. */
  const openCheck = async (id: string) => {
    await driver.get(`${server}/reports/${id}`);
    await find(By.css(`a[href^="/reports/${id}/check"]`)).click();
    await driver.wait(until.urlContains("/check?attempt="), 10_000);
  };
  const waitForStatus = (id: string, status: string) =>
    driver.wait(
      async () =>
        (await api.getReport(id, undefined, { client: asPerson })).report.status === status,
      10_000,
      `the report did not become ${status}`,
    );

  return {
    projectId,
    sender: { server, token: await tokenFor(["reports:create"]) },
    async read(reportId) {
      const answers = [await run("report", "show", reportId, "--json")];
      const list = async <T>(name: string): Promise<T[]> => {
        const entries: T[] = [];
        let after: string | null = null;
        do {
          const answer = await run(
            "report",
            name,
            reportId,
            "--json",
            ...(after ? ["--after", after] : []),
          );
          answers.push(answer);
          const page = JSON.parse(answer);
          entries.push(...page.untrusted.entries);
          after = page.next_cursor;
        } while (after);
        return entries;
      };
      return {
        report: JSON.parse(answers[0]!) as Report,
        steps: await list<Step>("steps"),
        network: await list<NetworkRequest>("requests"),
        logs: await list<LogEntry>("logs"),
        everything: answers.join("\n"),
      };
    },
    async accept(reportId) {
      await run("report", "accept", reportId);
    },
    async handOver(reportId, { commit, test_url, note, before, after }) {
      if (before.kind !== "none" || after.kind !== "none") throw new Error("Not needed yet");
      await run(
        "report",
        "hand-over",
        reportId,
        "--note",
        note,
        ...(commit ? ["--commit", commit] : []),
        ...(test_url ? ["--test-url", test_url] : []),
        "--without-before",
        before.reason,
        "--without-after",
        after.reason,
      );
    },
    async confirmAsAi(reportId, attempt) {
      try {
        const client = { server, token: agent };
        await api.actOnReport(reportId, { action: "confirm", attempt }, { client });
        return undefined;
      } catch (error) {
        if (error instanceof api.ApiError) return error.code;
        throw error;
      }
    },
    async stillBroken(reportId, attempt, note) {
      await openCheck(reportId);
      await find(button("Still broken")).click();
      const dialog = await find(By.css("[role=dialog]"));
      await driver.wait(until.elementIsVisible(dialog), 5_000);
      const title = await dialog.findElement(By.css("h2")).getText();
      if (title !== `Still broken: attempt ${attempt}`) throw new Error(`The form says: ${title}`);
      await dialog.findElement(By.css("textarea")).sendKeys(note);
      await dialog.findElement(By.css("button[type=submit]")).click();
      await waitForStatus(reportId, "open");
    },
    async confirm(reportId) {
      await openCheck(reportId);
      await find(button("It's fixed")).click();
      await waitForStatus(reportId, "confirmed");
    },
  };
}
