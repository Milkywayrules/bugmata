import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { watchTab } from "../capture/watch-tab.ts";

declare global {
  // Of our own world in this page, which the page cannot see.
  var usetarseeRuns: boolean | undefined;
}

/** Runs beside the page while QA records, and tells the background what happens. */
export default defineUnlistedScript(() => {
  if (globalThis.usetarseeRuns) return;
  globalThis.usetarseeRuns = true;
  watchTab(() => {
    globalThis.usetarseeRuns = false;
  });
});
