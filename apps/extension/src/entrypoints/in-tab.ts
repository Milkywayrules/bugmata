import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import { watchTab } from "../capture/watch-tab.ts";

declare global {
  // Of our own world in this page, which the page cannot see.
  var bugmataRuns: boolean | undefined;
}

/** Runs beside the page while QA records, and tells the background what happens. */
export default defineUnlistedScript(() => {
  if (globalThis.bugmataRuns) return;
  globalThis.bugmataRuns = true;
  watchTab(() => {
    globalThis.bugmataRuns = false;
  });
});
