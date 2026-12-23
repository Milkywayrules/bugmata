import { browser } from "wxt/browser";
import { readSites, saveSites } from "./store.ts";

/** The pattern for the site of an address, or undefined when nobody can record it. */
export function siteOf(address: string | undefined): string | undefined {
  const url = address ? URL.parse(address) : null;
  if (!url || !/^https?:$/.test(url.protocol)) return undefined;
  // A pattern cannot name a port, so all ports of a host are one site.
  return `${url.protocol}//${url.hostname}/*`;
}

/** Without the technical parts, for people. */
export const siteName = (site: string) => site.replace(/^https?:\/\//, "").replace(/\/\*$/, "");

/** The browser only asks right after a click, so nothing may wait before this. */
export const askForSite = (site: string) => browser.permissions.request({ origins: [site] });

/** Sites that QA allowed here, and for which the browser still has the permission. */
export async function allowedSites(): Promise<string[]> {
  const sites = await readSites();
  const held = await Promise.all(
    sites.map((site) => browser.permissions.contains({ origins: [site] })),
  );
  return sites.filter((_, at) => held[at]);
}

export async function rememberSite(site: string): Promise<boolean> {
  if (!(await browser.permissions.contains({ origins: [site] }))) return false;
  await saveSites([...new Set([...(await readSites()), site])]);
  return true;
}

export const forgetSite = async (site: string) =>
  saveSites((await readSites()).filter((each) => each !== site));
