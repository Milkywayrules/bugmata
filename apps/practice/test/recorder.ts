import * as api from "@usetarsee/contract/client";
import type { WebDriver } from "selenium-webdriver";
import { bugs } from "../src/bugs.ts";
import type { BrowserName, Extension } from "./browsers.ts";
import { madeUpCapture } from "./made-up-capture.ts";
import type { Person } from "./product.ts";

export type Words = { title: string; expected: string; actual: string };

/** How a bug gets from the browser into a report. */
export type Recorder = {
  extension?(browser: BrowserName): Extension;
  connect?(driver: WebDriver, person: Person): Promise<void>;
  /** Presses Start while the page under test is open. */
  start(driver: WebDriver): Promise<void>;
  /** Fills in the form, checks the preview and presses Submit. Returns the report's id. */
  submit(driver: WebDriver, person: Person, words: Words): Promise<string>;
};

/**
 * Sends a made-up capture instead of recording anything. It shows that the
 * server, the web app and the CLI work together, and nothing about capture.
 */
export const standIn: Recorder = {
  async start() {},
  async submit(_driver, { projectId, sender }, { title, expected, actual }) {
    const bug = bugs.find((candidate) => candidate.title === title);
    if (!bug) throw new Error(`No made-up capture for "${title}"`);
    const capture = madeUpCapture(bug);
    const body = { title, expected, actual, capture } as api.CreateReportBody;
    return (await api.createReport(projectId, body, { client: sender })).report.id;
  },
};

/** The recorder in our extension. Write its steps here when apps/extension can record. */
export const extension: Recorder | undefined = undefined as Recorder | undefined;
