import { Button } from "@usetarsee/ui/button";
import { useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { allowedSites, forgetSite, siteName } from "../../capture/sites.ts";
import { ask } from "../../lib/ask.ts";
import { dropAccess } from "../../lib/connection.ts";

/** The sites that QA may record, and the way to take that back. */
export function AllowedSites() {
  const [sites, setSites] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const read = () => void allowedSites().then(setSites);
    read();
    // QA allows sites in the popup, while this tab is not in view.
    document.addEventListener("visibilitychange", read);
    browser.permissions.onRemoved.addListener(read);
    return () => {
      document.removeEventListener("visibilitychange", read);
      browser.permissions.onRemoved.removeListener(read);
    };
  }, []);

  async function remove(site: string) {
    await forgetSite(site);
    // The server can be on the same site, and that permission stays.
    await dropAccess();
    await ask({ type: "sites_changed" });
    setSites(await allowedSites());
    heading.current?.focus();
  }

  if (sites.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
        Sites you allowed
      </h2>
      <p>usetarsee can read these sites, and it does so only while you record.</p>
      <ul className="space-y-2">
        {sites.map((site) => (
          <li key={site} className="flex items-center gap-3">
            <span className="min-w-0 flex-1 break-all">{siteName(site)}</span>
            <Button size="sm" variant="outline" onClick={() => void remove(site)}>
              Remove<span className="sr-only"> {siteName(site)}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
