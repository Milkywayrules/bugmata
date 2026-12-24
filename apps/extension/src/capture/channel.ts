/**
 * What `in-page.ts` tells `in-tab.ts`. The first runs inside the page, where it can
 * see requests and console messages, and the second runs beside it, where it can
 * reach the extension. They talk through events as JSON text, which works the same
 * in both browsers. The page can read and fake these events, so nothing in them
 * is a secret of ours, and nothing in them is trusted.
 */
export const FROM_PAGE = "usetarsee:from-page";
export const TO_PAGE = "usetarsee:to-page";
/** Asks if a script of ours is already at work in this page. */
export const ANYONE = "usetarsee:anyone";

export type PageMessage =
  | { type: "request"; id: number; method: string; url: string; headers: [string, string][] }
  | {
      type: "answer";
      id: number;
      status?: number | undefined;
      error?: string | undefined;
      headers?: [string, string][] | undefined;
    }
  | {
      type: "log";
      kind: "log" | "info" | "warn" | "error" | "exception";
      text: string;
      stack?: string | undefined;
    }
  /** The page changed its address without loading. */
  | { type: "moved"; replaced: boolean };

/** Long enough that a secret at the end is still whole when we look for it. */
export const RAW_TEXT = 4000;
export const RAW_STACK = 12_000;
