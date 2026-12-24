import { expect } from "@playwright/test";
import type { LogEntry, NetworkRequest, Report, Step } from "@usetarsee/contract";
import { PORTS } from "../../../scripts/dev-env.ts";

const server = `localhost:${PORTS.extensionTest}`;

/** Parts of what the tests type and what the shop sends. None of it may be in a report. */
export const SECRETS = ["hunter2", "qa.person", "tok_9f8e", "eyJhbGci"];

export async function read<T>(path: string): Promise<T> {
  const answer = await fetch(`http://${server}/as-person/v1/${path}`);
  expect(answer.status).toBe(200);
  return (await answer.json()) as T;
}

/** What the server has now, as a person of the project sees it. */
export async function readReport(address: string) {
  const id = new URL(address).pathname.split("/").at(-1);
  const report = await read<Report>(`reports/${id}`);
  const list = async <T>(name: string) =>
    (await read<{ untrusted: { entries: T[] } }>(`captures/${report.capture.id}/${name}`)).untrusted
      .entries;
  const [steps, requests, logs] = await Promise.all([
    list<Step>("steps"),
    list<NetworkRequest>("network"),
    list<LogEntry>("logs"),
  ]);
  return { report, steps, requests, logs, all: JSON.stringify([report, steps, requests, logs]) };
}

/** A file of a report, as the server gives it out. */
export async function download(asset: { id: string }) {
  const { url } = await read<{ url: string }>(`assets/${asset.id}/link`);
  const answer = await fetch(url);
  expect(answer.status).toBe(200);
  return Buffer.from(await answer.arrayBuffer());
}
