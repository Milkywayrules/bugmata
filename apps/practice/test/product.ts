/**
 * Everything the loop test does with usetarsee itself goes through this file,
 * so the test does not change when a screen or a command does.
 */
import { existsSync } from "node:fs";
import type { Handover } from "@usetarsee/contract";
import type { WebDriver } from "selenium-webdriver";
import type { BrowserName, Extension } from "./browsers.ts";
import type { FullReport } from "./report-check.ts";

export type Product = {
  extension(browser: BrowserName): Promise<Extension>;
  /** Signs a QA person in, in the web app and in the extension. */
  signIn(driver: WebDriver): Promise<void>;
  /** Presses Start in the extension while the page under test is open. */
  startCapture(driver: WebDriver): Promise<void>;
  /** Fills in the form, checks the preview and presses Submit. Returns the report's id. */
  submit(
    driver: WebDriver,
    words: { title: string; expected: string; actual: string },
  ): Promise<string>;
  /** Reads through the CLI. `everything` is the raw text of all its answers about this report. */
  read(id: string): Promise<FullReport & { everything: string }>;
  /** Accepts and hands over through the CLI, as an AI working for a member. */
  accept(id: string): Promise<void>;
  handOver(id: string, handover: Handover): Promise<void>;
  /** Tries to confirm with the AI's token. Returns whether the server allowed it. */
  confirmAsAi(id: string): Promise<boolean>;
  /** The confirm screen, used by the QA person. */
  stillBroken(driver: WebDriver, id: string, note: string): Promise<void>;
  confirm(driver: WebDriver, id: string): Promise<void>;
  stop(): Promise<void>;
};

const parts = {
  "report format": "packages/contract",
  extension: "apps/extension",
  server: "apps/api",
  "report screens": "apps/web",
  CLI: "packages/cli",
};

/** Why the loop cannot run yet, or undefined when it can. */
export function notReady(): string | undefined {
  const root = new URL("../../../", import.meta.url);
  const absent = Object.entries(parts)
    .filter(([, path]) => !existsSync(new URL(path, root)))
    .map(([name]) => name);
  if (absent.length) return `these parts do not exist yet: ${absent.join(", ")}`;
  return "the steps in apps/practice/test/product.ts are not written yet";
}

export async function startProduct(): Promise<Product> {
  throw new Error(notReady());
}
