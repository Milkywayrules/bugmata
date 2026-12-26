import {
  ALLOWED_HEADERS,
  CAPTURE_SCHEMA,
  type CaptureInput,
  logSchema,
  MAX_ADDRESS,
  MAX_CAPTURE_MS,
  MAX_ENTRIES,
  MAX_LOCALE,
  MAX_MISSING_FRAMES,
  MAX_SCREENSHOTS,
  requestSchema,
  type Step,
  stepSchema,
} from "@bugmata/contract";
import { cutText, TEXT_LIMIT, visibleText } from "@bugmata/contract/text";
import { type Browser, browser } from "wxt/browser";
import { readConnection } from "../lib/connection.ts";
import { browserName, systemName } from "./browser-name.ts";
import { forgetChoices, keepChoices } from "./choices.ts";
import { cleanAddress, cleanText } from "./clean.ts";
import type {
  Answer,
  Broadcast,
  Entry,
  HelloAnswer,
  Intent,
  LiveState,
  TabMessage,
  VideoInfo,
} from "./messages.ts";
import { Problem } from "./problem.ts";
import { allowedSites, rememberSite, siteOf } from "./sites.ts";
import {
  type Draft,
  forget,
  type Live,
  listShots,
  readEntries,
  readLive,
  readVideoEnd,
  saveDraft,
  saveEntries,
  saveIntent,
  saveLive,
  saveShot,
  takeIntent,
  timeOf,
  turnIntoDraft,
} from "./store.ts";

const NOT_HERE =
  "The browser does not let any extension record this page. Open the page with the bug and try again.";

/**
 * One change after the other. The browser may stop the background at any time, so
 * what counts is in the store, and two changes at once would overwrite each other.
 */
let queue: Promise<unknown> = Promise.resolve();
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export const stateOf = (live: Live | undefined): LiveState | null =>
  live
    ? {
        id: live.id,
        tabId: live.tabId,
        startedAt: live.startedAt,
        screenshots: live.screenshots,
        paused: live.pausedKey !== undefined,
        video: live.videoInfo !== undefined,
      }
    : null;

const toPages = (message: Broadcast) =>
  // Fails when no page of the extension is open.
  browser.runtime.sendMessage(message).catch(() => undefined) as Promise<unknown>;

async function showState(live: Live | undefined): Promise<void> {
  const text = live ? (live.pausedKey ? "II" : "REC") : "";
  await browser.action.setBadgeBackgroundColor({ color: "#fccf08" });
  await browser.action.setBadgeTextColor({ color: "#181719" });
  await browser.action.setBadgeText({ text });
  const title = live
    ? live.pausedKey
      ? "bugmata: paused, because this site is not allowed"
      : "bugmata: recording"
    : "bugmata";
  await browser.action.setTitle({ title });
  void toPages({ type: "changed", live: stateOf(live) });
}

const SCRIPTS = [
  { id: "in-tab", file: "/in-tab.js", world: "ISOLATED" },
  { id: "in-page", file: "/in-page.js", world: "MAIN" },
] as const;

/** Puts our scripts into every page of the allowed sites, but only while QA records. */
async function watchSites(sites: string[]): Promise<void> {
  await unwatchSites();
  if (sites.length === 0) return;
  await browser.scripting.registerContentScripts(
    SCRIPTS.map(({ id, file, world }) => ({
      id,
      js: [file],
      matches: sites,
      allFrames: true,
      matchOriginAsFallback: true,
      runAt: "document_start" as const,
      world,
      persistAcrossSessions: false,
    })),
  );
}

async function unwatchSites(): Promise<void> {
  const active = await browser.scripting.getRegisteredContentScripts();
  if (active.length) await browser.scripting.unregisterContentScripts();
}

/** For the page that is already open. The other pages get the scripts as they load. */
async function enter(tabId: number): Promise<void> {
  for (const { file, world } of SCRIPTS) {
    await browser.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: [file],
      world,
      injectImmediately: true,
    });
  }
}

// ---- What the report says about the browser --------------------------------

/** Runs inside the page, because its size and time zone count there. */
const measure = () => ({
  viewport: [innerWidth, innerHeight],
  ratio: devicePixelRatio,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  language: navigator.language,
});

async function environmentOf(tab: Browser.tabs.Tab): Promise<CaptureInput["environment"]> {
  // Error pages of the browser take no scripts, but a picture of them can be the report.
  const [answer] = await browser.scripting
    .executeScript({ target: { tabId: tab.id! }, func: measure })
    .catch(() => []);
  const here = answer?.result;
  const os = systemName((await browser.runtime.getPlatformInfo()).os);
  return {
    browser: browserName(navigator.userAgent),
    ...(os && { os }),
    viewport: [
      Math.max(0, Math.round(here?.viewport[0] ?? tab.width ?? 0)),
      Math.max(0, Math.round(here?.viewport[1] ?? tab.height ?? 0)),
    ],
    device_pixel_ratio: here?.ratio || 1,
    // A page can replace these, and the server refuses anything longer.
    timezone: (here?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone).slice(
      0,
      MAX_LOCALE,
    ),
    language: (here?.language || navigator.language).slice(0, MAX_LOCALE),
  };
}

const pageOf = (tab: Browser.tabs.Tab) => ({
  url: cutText(visibleText(cleanAddress(tab.url ?? "").text), MAX_ADDRESS).text,
  title: cutText(visibleText(cleanText(tab.title ?? "").text), TEXT_LIMIT).text,
});

// ---- Recording --------------------------------------------------------------

/** Without a project there is nowhere to send a capture. */
async function needConnection(): Promise<void> {
  if (await readConnection()) return;
  await browser.runtime.openOptionsPage();
  throw new Problem("Connect this browser to your project first.");
}

export async function start(tabId: number): Promise<Live> {
  await needConnection();
  if (await readLive()) throw new Problem("A recording is already running. Stop it first.");
  const tab = await browser.tabs.get(tabId);
  const site = siteOf(tab.url);
  const sites = await allowedSites();
  if (!site || !sites.includes(site)) throw new Problem(NOT_HERE);
  const environment = await environmentOf(tab);
  const live: Live = {
    id: crypto.randomUUID(),
    tabId,
    startedAt: Date.now(),
    screenshots: 0,
    paused: false,
    video: false,
    page: pageOf(tab),
    environment,
    frames: [],
  };
  await forgetChoices();
  // First the note that we record, because the scripts ask for it at once.
  await saveLive(live);
  try {
    await watchSites(sites);
    await enter(tabId);
  } catch {
    await forget(live.id, true);
    await unwatchSites();
    throw new Problem(NOT_HERE);
  }
  await showState(live);
  return live;
}

const nothingHidden = { headers: 0, inputs: 0, urls: 0, secrets: 0 };

/** A step that only the browser can see, and not the page. */
async function addStep(live: Live, step: Step, key: string = crypto.randomUUID()): Promise<string> {
  await saveEntries(live.id, [{ key, kind: "step", data: step, hidden: nothingHidden }]);
  return key;
}

const clockOf = (live: Live, at = Date.now()) =>
  Math.min(Math.max(0, at - live.startedAt), MAX_CAPTURE_MS);

/** Called when the recorded tab shows another page. Pauses on a site that QA did not allow. */
export async function lookAtTab(tabId: number, status?: string): Promise<void> {
  const live = await readLive();
  if (live?.tabId !== tabId) return;
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (!tab) return;
  const site = siteOf(tab.url);
  const blank = tab.url === "about:blank";
  if (!blank && !(site && (await allowedSites()).includes(site))) {
    if (live.pausedKey) return;
    live.pausedKey = await addStep(live, { t_ms: clockOf(live), action: "paused" });
    await saveLive(live);
    return showState(live);
  }
  if (live.pausedKey && !blank) await goOn(live);
  if (status !== "complete" || blank) return;
  // Our scripts start by themselves, except on an error page of the browser.
  const there = await browser.tabs
    .sendMessage(tabId, { type: "are_you_there" } satisfies Broadcast, { frameId: 0 })
    .catch(() => false);
  if (there) return;
  await enter(tabId).catch(() =>
    addStep(live, { t_ms: clockOf(live), action: "navigate", url: pageOf(tab).url }),
  );
}

async function goOn(live: Live): Promise<void> {
  const key = live.pausedKey!;
  const paused = (await readEntries(live.id)).find((entry) => entry.key === key);
  if (paused?.kind === "step") {
    await addStep(live, { ...paused.data, until_ms: clockOf(live) }, key);
  }
  delete live.pausedKey;
  await saveLive(live);
  await showState(live);
}

/** Follows a change of the sites that QA allows, in the middle of a recording too. */
export async function continueHere(): Promise<void> {
  const live = await readLive();
  if (!live) return;
  await watchSites(await allowedSites());
  await lookAtTab(live.tabId, "complete");
}

/** Answers a page that asks if it is recorded. */
export async function greet(sender: Browser.runtime.MessageSender): Promise<HelloAnswer | null> {
  const live = await readLive();
  if (!live || sender.tab?.id !== live.tabId) return null;
  return { id: live.id, startedAt: live.startedAt, headers: [...ALLOWED_HEADERS] };
}

const SCHEMAS = { step: stepSchema, request: requestSchema.omit({ id: true }), log: logSchema };
const chosenSchema = stepSchema.shape.chosen;
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

/** The page could have sent this instead of our script, so nothing in it is taken as it is. */
function checked(entry: Entry): Entry[] {
  const schema = Object.hasOwn(SCHEMAS, entry?.kind) ? SCHEMAS[entry.kind] : undefined;
  const data = schema?.safeParse(entry.data);
  if (!data?.success || !/^[\w-]{1,60}$/.test(entry.key)) return [];
  const { headers, inputs, urls, secrets } = entry.hidden ?? {};
  if (![headers, inputs, urls, secrets].every(isCount)) return [];
  const { key, kind } = entry;
  // Only the check page may put the option into a step.
  if (kind === "step" && (data.data as Step).chosen !== undefined) return [];
  const chosen = kind === "step" ? chosenSchema.safeParse(entry.chosen).data : undefined;
  return [
    {
      key,
      kind,
      data: data.data,
      hidden: { headers, inputs, urls, secrets },
      ...(chosen && { chosen }),
    } as Entry,
  ];
}

export async function take(
  message: Extract<TabMessage, { type: "entries" }>,
  sender: Browser.runtime.MessageSender,
): Promise<void> {
  const live = await readLive();
  if (!live || sender.tab?.id !== live.tabId) return;
  // A page that hung or slept can still have something of the recording from before.
  if (message.recording !== live.id) return;
  // Our script stays in an open page after QA takes the permission back. A frame
  // without an address of its own belongs to its page.
  // While the recording is paused, only the page that QA just left may finish its part.
  // A frame of an allowed site can also sit in a page that is not allowed.
  if (live.pausedKey && sender.frameId !== 0) return;
  const site = siteOf(sender.origin) ?? siteOf(sender.url) ?? siteOf(sender.tab.url);
  if (!site || !(await allowedSites()).includes(site)) return;
  const entries = message.entries.slice(0, MAX_ENTRIES).flatMap(checked);
  if (entries.length) {
    // Without the option, a report is still a report.
    await keepChoices(live.id, entries).catch(console.error);
    await saveEntries(
      live.id,
      entries.map((entry) => {
        if (entry.kind !== "step") return entry;
        const { chosen: _, ...others } = entry;
        return others;
      }),
    );
  }
  const origins = message.frames.map((frame) => URL.parse(frame)?.origin).filter((each) => !!each);
  const frames = [...new Set([...live.frames, ...(origins as string[])])].slice(
    0,
    MAX_MISSING_FRAMES,
  );
  if (frames.length > live.frames.length) await saveLive({ ...live, frames });
  if (clockOf(live) >= MAX_CAPTURE_MS) void finish().catch(console.error);
}

export async function addNewTab(openerId: number | undefined): Promise<void> {
  const live = await readLive();
  if (live && live.tabId === openerId && !live.pausedKey) {
    await addStep(live, { t_ms: clockOf(live), action: "new_tab" });
  }
}

// ---- Screenshots -------------------------------------------------------------

/** The part of the tab that is in view. Undefined when another tab is in front of it. */
async function photograph(tabId: number): Promise<Blob | undefined> {
  const tab = await browser.tabs.get(tabId);
  const inFront = async () =>
    (await browser.tabs.query({ active: true, windowId: tab.windowId }))[0]?.id === tabId;
  if (!(await inFront())) return undefined;
  const address = await browser.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  // QA may have changed the tab in between, and that one is none of our business.
  if (!(await inFront())) return undefined;
  const bytes = Uint8Array.from(atob(address.slice(address.indexOf(",") + 1)), (letter) =>
    letter.charCodeAt(0),
  );
  return new Blob([bytes], { type: "image/png" });
}

async function keepShot(draftId: string, blob: Blob, taken_ms: number): Promise<void> {
  const image = await createImageBitmap(blob);
  const { width, height } = image;
  image.close();
  const key = `${String(taken_ms).padStart(9, "0")}-${crypto.randomUUID().slice(0, 8)}`;
  await saveShot({ key, draftId, blob, taken_ms, marks: [], width, height });
}

/** One more screenshot in a running recording. */
export async function addScreenshot(): Promise<Live> {
  const live = (await readLive())!;
  if (live.pausedKey) throw new Problem("The recording is paused. Allow this site first.");
  if (live.screenshots >= MAX_SCREENSHOTS) {
    throw new Problem(`A report holds up to ${MAX_SCREENSHOTS} screenshots.`);
  }
  const blob = await photograph(live.tabId).catch(() => undefined);
  if (!blob) throw new Problem("Go to the tab that you record, and take the screenshot there.");
  await keepShot(live.id, blob, clockOf(live));
  live.screenshots += 1;
  await saveLive(live);
  await showState(live);
  return live;
}

const emptyRest = {
  words: { title: "", expected: "", actual: "" },
  hiddenNames: [],
  revealed: [],
  titleHidden: false,
  out: { entries: [], shots: [], video: false, sound: false },
} satisfies Partial<Draft>;

const common = () => ({
  schema: CAPTURE_SCHEMA as typeof CAPTURE_SCHEMA,
  extension_version: browser.runtime.getManifest().version,
});

/** Only a picture, for a bug that has already happened. Needs no permission for the site. */
export async function screenshotOnly(tabId: number): Promise<string> {
  await needConnection();
  const tab = await browser.tabs.get(tabId);
  const blob = await photograph(tabId).catch(() => undefined);
  if (!blob) throw new Problem(NOT_HERE);
  const id = crypto.randomUUID();
  await keepShot(id, blob, 0);
  await saveDraft({
    id,
    madeAt: Date.now(),
    capture: {
      ...common(),
      kind: "screenshot",
      client_id: id,
      captured_at: new Date().toISOString(),
      duration_ms: 0,
      page: pageOf(tab),
      environment: await environmentOf(tab),
      not_captured: [],
    },
    entries: null,
    ...structuredClone(emptyRest),
  });
  await openCheck(id);
  return id;
}

// ---- Video -------------------------------------------------------------------

export async function videoStarted(video: VideoInfo): Promise<Live> {
  const live = await readLive();
  if (!live) throw new Problem("The recording is already over.");
  live.videoInfo = video;
  live.video = true;
  await saveLive(live);
  await showState(live);
  return live;
}

// ---- The end -----------------------------------------------------------------

const checkPage = (id: string) => browser.runtime.getURL(`/check.html?id=${id}`);
export const openCheck = (id: string) => browser.tabs.create({ url: checkPage(id) });

/** How long frames may still send entries after Stop, in milliseconds. */
const FRAMES_SETTLE = 150;
let finishing: string | undefined;

/** Stops, and opens the page where QA checks everything. */
export async function finish(): Promise<string | undefined> {
  const live = await readLive();
  // A second press must not add a second picture.
  if (!live || finishing === live.id) return undefined;
  finishing = live.id;
  // The last picture shows the bug, so it comes before anything else changes.
  if (!live.pausedKey && live.screenshots < MAX_SCREENSHOTS) {
    // A picture that fails, such as on a full disk, must not keep the recording going.
    await photograph(live.tabId)
      .then((blob) => blob && keepShot(live.id, blob, clockOf(live)))
      .catch(console.error);
  }
  const endedAt = Date.now();
  try {
    await leaveTab(live, true);
    // The page waits until we have its last entries, but its frames do not.
    await new Promise((resolve) => {
      setTimeout(resolve, FRAMES_SETTLE);
    });
    return await inTurn(() => makeDraft(live.id, endedAt));
  } finally {
    // After a failure QA can press Stop again.
    finishing = undefined;
  }
}

async function leaveTab(live: Live, keep: boolean): Promise<void> {
  await unwatchSites();
  const message: Broadcast = { type: "finish_tab", keep };
  await browser.tabs.sendMessage(live.tabId, message).catch(() => undefined);
}

async function makeDraft(id: string, endedAt: number): Promise<string | undefined> {
  const live = await readLive();
  if (live?.id !== id) return undefined;
  const length = clockOf(live, endedAt);
  const all = (await readEntries(live.id)).filter((entry) => timeOf(entry) <= length);
  const count = (kind: Entry["kind"]) => all.filter((entry) => entry.kind === kind).length;
  const tooMany = (["step", "request", "log"] as const).some((kind) => count(kind) >= MAX_ENTRIES);
  const entries = (["step", "request", "log"] as const).flatMap((kind) =>
    all.filter((entry) => entry.kind === kind).slice(-MAX_ENTRIES),
  );
  const sites = await allowedSites();
  const missing_frames = live.frames.filter((frame) => !sites.includes(siteOf(frame) ?? ""));
  const { videoInfo } = live;
  const draft: Draft = {
    id: live.id,
    madeAt: endedAt,
    capture: {
      ...common(),
      kind: "recording",
      client_id: live.id,
      captured_at: new Date(live.startedAt).toISOString(),
      duration_ms: length,
      page: { ...live.page, missing_frames },
      environment: live.environment,
      not_captured: tooMany ? ["older_entries"] : [],
    },
    entries,
    ...(videoInfo && {
      video: {
        ...videoInfo,
        duration_ms: Math.max(0, endedAt - videoInfo.startedAt),
        media_type: "video/webm" as const,
        ready: false,
      },
    }),
    ...structuredClone(emptyRest),
  };
  await turnIntoDraft(draft);
  await showState(undefined);
  // The page that records the video turns into the page for checking.
  const taken = videoInfo && (await toPages({ type: "finished", draftId: draft.id }));
  if (!taken) await openCheck(draft.id);
  return draft.id;
}

export async function discard(): Promise<void> {
  const live = await readLive();
  if (!live) return;
  await leaveTab(live, false);
  await forget(live.id, true);
  await showState(undefined);
  await toPages({ type: "finished", draftId: null });
}

/** After the browser was closed in the middle of a recording. */
export async function recover(): Promise<void> {
  const live = await readLive();
  if (!live) return showState(undefined);
  const last = (await readEntries(live.id)).at(-1);
  const shot = (await listShots(live.id)).at(-1);
  const until = await readVideoEnd(live.id);
  const video = live.videoInfo ? clockOf(live, live.videoInfo.startedAt) + until : 0;
  const at = Math.max(last ? timeOf(last) : 0, shot?.taken_ms ?? 0, video);
  await unwatchSites();
  await makeDraft(live.id, live.startedAt + at);
}

// ---- Permission ----------------------------------------------------------------

export const intend = (intent: Intent) => saveIntent(intent);

/**
 * Goes on with what QA wanted, after the browser asked for the permission. Both
 * the popup and the browser report the answer, because the popup may close while
 * the question is open. Only the first one counts.
 */
export async function permissionAnswered(granted: boolean): Promise<Answer> {
  const intent = await takeIntent();
  const live = await readLive();
  if (!intent || !granted) return { live: stateOf(live) };
  if (!(await rememberSite(intent.site))) return { live: stateOf(live) };
  if (intent.what === "go_on") {
    await continueHere();
    return { live: stateOf(await readLive()) };
  }
  if (intent.what === "record") return { live: stateOf(await start(intent.tabId)) };
  const tab = await browser.tabs.get(intent.tabId);
  await browser.tabs.create({
    url: browser.runtime.getURL(`/video.html?tab=${intent.tabId}`),
    windowId: tab.windowId,
    index: tab.index + 1,
  });
  return { live: stateOf(live) };
}
