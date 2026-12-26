import type { CaptureInput } from "@bugmata/contract";
import { MAX_ENTRIES } from "@bugmata/contract/rules";
import { forgetChoices } from "./choices.ts";
import type { Entry, Intent, LiveState, VideoInfo } from "./messages.ts";
import type { Mark } from "./picture.ts";

/**
 * Everything that is recorded stays here, on this device, until QA submits or
 * deletes it. Like the connection, it is in IndexedDB and not in `storage.local`,
 * which code inside a web page could read.
 */

/** The recording that is going on. */
export interface Live extends LiveState {
  page: { url: string; title: string };
  environment: CaptureInput["environment"];
  /** The step that says that the recording is paused, while it is. */
  pausedKey?: string;
  /** Sites of the frames that the page showed. */
  frames: string[];
  videoInfo?: VideoInfo;
}

/** A capture that QA looks at, and that is not on the server yet. */
export interface Draft {
  id: string;
  madeAt: number;
  capture: Omit<CaptureInput, "assets" | "removed" | "redactions" | "steps" | "network" | "logs">;
  entries: Entry[] | null;
  video?: VideoInfo & {
    duration_ms: number;
    media_type: "video/webm" | "video/mp4";
    ready: boolean;
  };
  words: { title: string; expected: string; actual: string };
  /** Keys of the steps whose name QA hid. */
  hiddenNames: string[];
  /** Keys of the steps whose chosen option QA revealed. */
  revealed: string[];
  titleHidden: boolean;
  /** What QA took out. It stays here until the end, so that they can put it back. */
  out: { entries: string[]; shots: string[]; video: boolean; sound: boolean };
  /**
   * Set when a report may have reached the server, although no answer came back.
   * From then on it must not change, because the server keeps the first one it got.
   */
  sent?: {
    projectId: string;
    body: unknown;
    /** The server's id for each file, by its place in the report. */
    files: Record<number, string>;
  };
  /** Set when an earlier try may have reached the server, although this can change again. */
  reported?: true;
}

export interface Shot {
  key: string;
  draftId: string;
  blob: Blob;
  taken_ms: number;
  marks: Mark[];
  width: number;
  height: number;
}

const STORES = ["live", "intent", "sites", "entries", "drafts", "shots", "video"] as const;
type StoreName = (typeof STORES)[number];

let database: Promise<IDBDatabase> | undefined;
const reopen = () => {
  database = undefined;
};
function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("bugmata-captures", 1);
    request.addEventListener("upgradeneeded", () => {
      for (const name of STORES) request.result.createObjectStore(name);
    });
    request.addEventListener("success", () => {
      request.result.addEventListener("close", reopen);
      request.result.addEventListener("versionchange", () => {
        request.result.close();
        reopen();
      });
      resolve(request.result);
    });
    request.addEventListener("error", () => reject(request.error));
  }).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
  return database;
}

async function run<T>(
  names: StoreName | StoreName[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const transaction = (await open()).transaction(names, mode);
  return new Promise((resolve, reject) => {
    const request = work(transaction);
    transaction.addEventListener("complete", () => resolve(request?.result));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}

/** All keys that start with this text. */
const under = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

const get = <T>(name: StoreName, key: string) =>
  run<T>(name, "readonly", (tx) => tx.objectStore(name).get(key));
const put = (name: StoreName, key: string, value: unknown) =>
  run(name, "readwrite", (tx) => tx.objectStore(name).put(value, key));
const remove = (name: StoreName, key: string | IDBKeyRange) =>
  run(name, "readwrite", (tx) => {
    tx.objectStore(name).delete(key);
    return undefined;
  });

export const readLive = () => get<Live>("live", "current");
export const saveLive = (live: Live) => put("live", "current", live);

export const saveIntent = (intent: Intent) =>
  put("intent", "current", { ...intent, at: Date.now() });
/** The question of the browser can stay open for a while. */
const INTENT_LASTS = 2 * 60_000;
/**
 * Reads it and forgets it, so that it happens once. In Firefox a refusal can stay
 * unheard, and a permission given much later must not start anything.
 */
export async function takeIntent(): Promise<Intent | undefined> {
  const intent = await get<Intent & { at: number }>("intent", "current");
  await remove("intent", "current");
  return intent && Date.now() - intent.at < INTENT_LASTS ? intent : undefined;
}

/** The sites that QA allowed, as patterns such as `https://shop.example/*`. */
export const readSites = async () => (await get<string[]>("sites", "all")) ?? [];
export const saveSites = (sites: string[]) => put("sites", "all", sites);

/** So many more may come before we drop some, because each time costs a look at all of them. */
const MARGIN = 500;

/** Adds entries, and drops the oldest of a kind when there are too many. Says whether it did. */
export async function saveEntries(id: string, entries: Entry[]): Promise<boolean> {
  let dropped = false;
  await run("entries", "readwrite", (tx) => {
    const store = tx.objectStore("entries");
    const kinds = new Set(entries.map((entry) => entry.kind));
    for (const entry of entries) store.put(entry, `${id}/${entry.kind}/${entry.key}`);
    for (const kind of kinds) {
      const range = under(`${id}/${kind}/`);
      const count = store.count(range);
      count.addEventListener("success", () => {
        if (count.result <= MAX_ENTRIES + MARGIN) return;
        dropped = true;
        const all = store.getAll(range);
        all.addEventListener("success", () => {
          const oldest = byTime(all.result as Entry[]).slice(0, count.result - MAX_ENTRIES);
          for (const entry of oldest) store.delete(`${id}/${kind}/${entry.key}`);
        });
      });
    }
    return undefined;
  });
  return dropped;
}

export const timeOf = (entry: Entry) =>
  entry.kind === "request" ? entry.data.start_ms : entry.data.t_ms;
export const byTime = (entries: Entry[]) => entries.toSorted((a, b) => timeOf(a) - timeOf(b));

export const readEntries = async (id: string) =>
  byTime(
    (await run<Entry[]>("entries", "readonly", (tx) =>
      tx.objectStore("entries").getAll(under(`${id}/`)),
    )) ?? [],
  );

export const readDraft = (id: string) => get<Draft>("drafts", id);
export const saveDraft = (draft: Draft) => put("drafts", draft.id, draft);
export const listDrafts = async () =>
  (
    (await run<Draft[]>("drafts", "readonly", (tx) => tx.objectStore("drafts").getAll())) ?? []
  ).toSorted((a, b) => b.madeAt - a.madeAt);

/** The recording becomes a draft in one go, so that neither is lost when the browser closes. */
export const turnIntoDraft = (draft: Draft) =>
  run(["drafts", "live", "entries"], "readwrite", (tx) => {
    tx.objectStore("drafts").put(draft, draft.id);
    tx.objectStore("live").delete("current");
    tx.objectStore("entries").delete(under(`${draft.id}/`));
    return undefined;
  });

/** Deletes a recording or a draft with all of its files. */
export async function forget(id: string, live: boolean): Promise<void> {
  await run(["drafts", "live", "entries", "shots", "video"], "readwrite", (tx) => {
    if (live) tx.objectStore("live").delete("current");
    tx.objectStore("drafts").delete(id);
    for (const name of ["entries", "shots", "video"]) tx.objectStore(name).delete(under(`${id}/`));
    return undefined;
  });
  // The recording is gone by now, so a failure here must not look like one there.
  await forgetChoices(id).catch(console.error);
}

export const saveShot = (shot: Shot) => put("shots", `${shot.draftId}/${shot.key}`, shot);
export const removeShot = (shot: Shot) => remove("shots", `${shot.draftId}/${shot.key}`);
export const listShots = async (draftId: string) =>
  (
    (await run<Shot[]>("shots", "readonly", (tx) =>
      tx.objectStore("shots").getAll(under(`${draftId}/`)),
    )) ?? []
  ).toSorted((a, b) => a.taken_ms - b.taken_ms);

/**
 * The video arrives in pieces, so that a crash costs a moment and not all of it.
 * Pieces with the same `from` belong together. The video is black between two parts.
 */
export interface VideoPiece {
  /** When its part began and until when it goes, in milliseconds since the video began. */
  from: number;
  to: number;
  data: Blob;
}
const pieceKey = (id: string, at: number) => `${id}/chunk/${String(at).padStart(6, "0")}`;
export const saveVideoPiece = (id: string, at: number, piece: VideoPiece) =>
  put("video", pieceKey(id, at), piece);
export const readVideoPieces = async (id: string) =>
  (await run<VideoPiece[]>("video", "readonly", (tx) =>
    tx.objectStore("video").getAll(under(`${id}/chunk/`)),
  )) ?? [];
/** How far the stored video goes, without reading all of it. */
export const readVideoEnd = async (id: string) =>
  (
    await run<IDBCursorWithValue | null>("video", "readonly", (tx) =>
      tx.objectStore("video").openCursor(under(`${id}/chunk/`), "prev"),
    )
  )?.value.to ?? 0;
export const readVideo = (id: string) => get<Blob>("video", `${id}/whole`);
export const saveVideo = (id: string, video: Blob) =>
  run("video", "readwrite", (tx) => {
    tx.objectStore("video").put(video, `${id}/whole`);
    tx.objectStore("video").delete(under(`${id}/chunk/`));
    return undefined;
  });
export const removeVideo = (id: string) => remove("video", under(`${id}/`));

/** The finished files of a report, in the order in which the report names them. */
export const saveFiles = (id: string, files: Blob[]) =>
  run("video", "readwrite", (tx) => {
    const store = tx.objectStore("video");
    store.delete(under(`${id}/file/`));
    for (const [at, file] of files.entries()) store.put(file, `${id}/file/${10 + at}`);
    return undefined;
  });
export const readFiles = async (id: string) =>
  (await run<Blob[]>("video", "readonly", (tx) =>
    tx.objectStore("video").getAll(under(`${id}/file/`)),
  )) ?? [];
