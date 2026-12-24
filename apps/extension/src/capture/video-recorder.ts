import { MAX_VIDEO_BYTES } from "@usetarsee/contract";
import { type Browser, browser } from "wxt/browser";
import type { VideoInfo } from "./messages.ts";
import { Problem } from "./problem.ts";
import { allowedSites, siteOf } from "./sites.ts";
import { saveVideoPiece, type VideoPiece } from "./store.ts";

const FIREFOX = import.meta.env.FIREFOX;

export interface Choice {
  voice: boolean;
  pageSound: boolean;
}

/** Lets QA pick what to record. The browser only asks right after a click. */
export async function pickPicture({ pageSound }: Choice): Promise<MediaStream> {
  const options = {
    video: { frameRate: { max: 15 }, ...(!FIREFOX && { displaySurface: "browser" }) },
    audio: pageSound,
    // Only Chrome knows these. They keep this page out of the list, and the choice fixed.
    selfBrowserSurface: "exclude",
    surfaceSwitching: "exclude",
  };
  try {
    return await navigator.mediaDevices.getDisplayMedia(options as DisplayMediaStreamOptions);
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotFoundError") {
      throw new Problem("Your browser found nothing to record.");
    }
    throw new Problem("Nothing was chosen, so nothing is recorded. Try again when you are ready.");
  }
}

export async function pickVoice(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Problem(
      "Your browser did not allow the microphone. Allow it, or turn off your voice and try again.",
    );
  }
}

/** What the picture shows. Firefox does not tell, so there it is a guess by size. */
function surfaceOf(track: MediaStreamTrack): VideoInfo["surface"] {
  const { displaySurface, width = 0, height = 0 } = track.getSettings();
  if (displaySurface === "browser") return "tab";
  if (displaySurface === "monitor") return "screen";
  if (displaySurface === "window") return "window";
  const [screenWidth, screenHeight] = [screen.width, screen.height].map((size) =>
    Math.floor(size * devicePixelRatio),
  );
  return width >= screenWidth! && height >= screenHeight! ? "screen" : "window";
}

/** Several sounds become one, because a video file plays only its first sound. */
function mix(streams: MediaStream[]): { track?: MediaStreamTrack; close: () => void } {
  const heard = streams.filter((stream) => stream.getAudioTracks().length > 0);
  if (heard.length < 2) return { track: heard[0]?.getAudioTracks()[0], close: () => {} } as never;
  const context = new AudioContext();
  const target = context.createMediaStreamDestination();
  for (const stream of heard) context.createMediaStreamSource(stream).connect(target);
  return { track: target.stream.getAudioTracks()[0]!, close: () => void context.close() };
}

export interface VideoRecording {
  info: VideoInfo;
  /** Looks again if the site is allowed, after QA changed that. */
  look(): void;
  /** Resolves when the last piece is stored. */
  stop(): Promise<void>;
}

const PIECE_MS = 250;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function isAllowed(tab: Browser.tabs.Tab): Promise<boolean> {
  // Without the right to a site, the browser leaves its address out.
  const site = siteOf(tab.url);
  return site !== undefined && (await allowedSites()).includes(site);
}

/** One go of the browser's recorder. It ends when QA leaves the allowed sites. */
interface Part {
  recorder: MediaRecorder;
  from: number;
  /** False as soon as the tab showed another site. */
  clean: Promise<boolean>;
  /** Resolves after its last piece came. */
  stopped: Promise<void>;
}

/**
 * Records while the tab shows an allowed site, and nothing in between.
 *
 * The browser tells us about another site only after it is there, so a picture of it
 * may already be recorded. That is why a piece is stored only after the tab was seen
 * on an allowed site later than the piece was made. Until then it is only in memory.
 */
export function recordVideo(
  id: string,
  tabId: number,
  picture: MediaStream,
  voice: MediaStream | undefined,
  onEnd: (why: "ended" | "full" | "failed") => void,
): VideoRecording {
  const streams = [picture, ...(voice ? [voice] : [])];
  const sound = mix(streams);
  const tracks = [...picture.getVideoTracks(), ...(sound.track ? [sound.track] : [])];
  const types = sound.track ? ["vp9,opus", "vp8,opus"] : ["vp9", "vp8"];
  const mimeType = types
    .map((codecs) => `video/webm;codecs=${codecs}`)
    .find((type) => MediaRecorder.isTypeSupported(type));
  const startedAt = Date.now();
  const clock = () => Date.now() - startedAt;

  let part: Part | undefined;
  let over = false;
  let pieces = 0;
  let bytes = 0;
  let saving: Promise<unknown> = Promise.resolve();
  let returning = 0;

  const isThere = () => browser.tabs.get(tabId).then(isAllowed, () => false);
  const enable = (on: boolean) => {
    for (const stream of streams) for (const track of stream.getTracks()) track.enabled = on;
  };
  const save = (piece: VideoPiece) => {
    bytes += piece.data.size;
    if (bytes > MAX_VIDEO_BYTES * 0.95) finish("full");
    return saveVideoPiece(id, pieces++, piece);
  };
  /** One after the other, so that the pieces stay in order. */
  const inOrder = (work: () => Promise<unknown>) => {
    saving = saving.then(work).catch((error: unknown) => {
      console.error(error);
      finish("failed");
    });
  };

  function startPart(): void {
    enable(true);
    const recorder = new MediaRecorder(new MediaStream(tracks), {
      ...(mimeType && { mimeType }),
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 64_000,
    });
    const stopped = new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
    });
    const mine: Part = { recorder, from: clock(), clean: Promise.resolve(true), stopped };
    recorder.addEventListener("dataavailable", ({ data }) => {
      if (!data.size) return;
      const to = clock();
      // A little later, because a picture can be faster than the news about its site.
      const later = wait(PIECE_MS).then(isThere);
      inOrder(async () => {
        const there = await later;
        // The tab may have been elsewhere and come back, which only the events tell.
        if (there && (await mine.clean)) return save({ from: mine.from, to, data });
        leave(mine);
        return undefined;
      });
    });
    recorder.addEventListener("error", () => finish("failed"));
    part = mine;
    recorder.start(PIECE_MS);
    // While nothing moves on the page, the recorder gives no pieces by itself.
    const timer = setInterval(() => {
      if (recorder.state === "recording") recorder.requestData();
    }, PIECE_MS);
    void stopped.then(() => clearInterval(timer));
  }

  function leave(from: Part): void {
    from.clean = Promise.resolve(false);
    if (part !== from) return;
    part = undefined;
    enable(false);
    if (from.recorder.state !== "inactive") from.recorder.stop();
    const to = clock();
    inOrder(() => save({ from: from.from, to, data: new Blob() }));
    void comeBack();
  }

  /** Goes on when the tab shows an allowed site, and no longer the picture of the last one. */
  async function comeBack(): Promise<void> {
    const mine = ++returning;
    if (!(await isThere())) return;
    await browser.scripting
      .executeScript({
        target: { tabId },
        injectImmediately: true,
        func: () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      })
      // An error page of the browser takes no scripts.
      .catch(() => wait(1000));
    await wait(PIECE_MS);
    const there = await isThere();
    // Something newer is on its way when the numbers differ.
    if (there && mine === returning && !part && !over) startPart();
  }

  const onUpdated = (changed: number, { status }: { status?: string }, tab: Browser.tabs.Tab) => {
    if (changed !== tabId || !status) return;
    if (!part) return void comeBack();
    const mine = part;
    const allowed = isAllowed(tab);
    mine.clean = mine.clean.then(async (clean) => (await allowed) && clean);
    void mine.clean.then((clean) => {
      if (!clean) leave(mine);
    });
  };
  browser.tabs.onUpdated.addListener(onUpdated);

  const { promise: stopped, resolve: ended } = Promise.withResolvers<void>();
  function finish(why: "ended" | "full" | "failed"): void {
    if (over) return;
    over = true;
    const last = part;
    if (last && last.recorder.state !== "inactive") last.recorder.stop();
    void (last?.stopped ?? Promise.resolve()).then(() => {
      for (const stream of streams) for (const track of stream.getTracks()) track.stop();
      sound.close();
      const to = clock();
      // Black until here.
      if (!last) inOrder(() => save({ from: to, to, data: new Blob() }));
      // The last pieces still need the news about the tab.
      inOrder(async () => browser.tabs.onUpdated.removeListener(onUpdated));
      ended();
      onEnd(why);
    });
  }
  // The person pressed the browser's own button to stop sharing.
  picture.getVideoTracks()[0]?.addEventListener("ended", () => finish("ended"));
  const info: VideoInfo = {
    startedAt,
    surface: surfaceOf(picture.getVideoTracks()[0]!),
    microphone: voice !== undefined,
    page_sound: picture.getAudioTracks().length > 0,
  };
  startPart();

  return {
    info,
    look() {
      const mine = part;
      if (!mine) return void comeBack();
      void isThere().then((there) => {
        if (!there) leave(mine);
      });
    },
    async stop() {
      finish("ended");
      await stopped;
      await saving;
    },
  };
}
