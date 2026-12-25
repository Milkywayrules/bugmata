import type { LogEntry, NetworkRequest, Step } from "@bugmata/contract";

/** How many parts were hidden in one entry. The report only gets the sums. */
export interface Hidden {
  headers: number;
  inputs: number;
  urls: number;
  secrets: number;
}

/** One thing that happened. A later one with the same key replaces it, such as when a request ends. */
export type Entry = { key: string; hidden: Hidden } & (
  | {
      kind: "step";
      data: Step;
      /** The option chosen in a dropdown. The background puts it apart, so it is never stored with the step. */
      chosen?: string;
    }
  | { kind: "request"; data: Omit<NetworkRequest, "id"> }
  | { kind: "log"; data: LogEntry }
);

/** From a page that is being recorded. The page can fake these, so the background checks each one. */
export type TabMessage =
  | { type: "hello" }
  /** `recording` is the id that the answer to `hello` gave. */
  | { type: "entries"; recording: string; entries: Entry[]; frames: string[] };

export interface HelloAnswer {
  /** Changes with each recording. */
  id: string;
  startedAt: number;
  /** The only headers that may be kept. */
  headers: string[];
}

/** What QA wants to do once the browser has the permission for a site. */
export interface Intent {
  what: "record" | "video" | "go_on";
  tabId: number;
  site: string;
}

/** From the pages of the extension. */
export type PageRequest =
  | { type: "state" }
  | { type: "intend"; intent: Intent }
  | { type: "allowed"; granted: boolean }
  | { type: "start"; tabId: number }
  | { type: "video_started"; video: VideoInfo }
  | { type: "stop" }
  | { type: "discard" }
  | { type: "sites_changed" }
  | { type: "screenshot"; tabId: number };

export interface VideoInfo {
  startedAt: number;
  surface: "tab" | "window" | "screen";
  microphone: boolean;
  page_sound: boolean;
}

export interface LiveState {
  id: string;
  tabId: number;
  startedAt: number;
  screenshots: number;
  paused: boolean;
  video: boolean;
}

/** `problem` is a sentence that QA can read and act on. */
export type Answer = { live: LiveState | null; problem?: string; draftId?: string };

/** From the background to the tabs and the pages of the extension. */
export type Broadcast =
  /** `keep` is false when QA deletes the recording. Otherwise the page answers once we have it all. */
  | { type: "finish_tab"; keep: boolean }
  | { type: "are_you_there" }
  | { type: "changed"; live: LiveState | null }
  /** The recording ended. The page that records the video stops and answers true. */
  | { type: "finished"; draftId: string | null };
