import { MAX_VIDEO_BYTES } from "@usetarsee/contract";
import type { VideoInfo } from "./messages.ts";
import { Problem } from "./problem.ts";
import { saveVideoChunk } from "./store.ts";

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
  /** Black and silent, while the clock goes on. So the video stays in step with the rest. */
  setPaused(paused: boolean): void;
  /** Resolves when the last piece is stored. */
  stop(): Promise<void>;
}

export function recordVideo(
  id: string,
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
  const recorder = new MediaRecorder(new MediaStream(tracks), {
    ...(mimeType && { mimeType }),
    videoBitsPerSecond: 2_000_000,
    audioBitsPerSecond: 64_000,
  });

  let chunks = 0;
  let bytes = 0;
  let saving: Promise<unknown> = Promise.resolve();
  let why: "ended" | "full" | "failed" = "ended";
  const stopped = new Promise<void>((resolve) => {
    recorder.addEventListener("stop", () => {
      for (const stream of streams) for (const track of stream.getTracks()) track.stop();
      sound.close();
      resolve();
      onEnd(why);
    });
  });
  const finish = (reason: typeof why) => {
    if (recorder.state === "inactive") return;
    why = reason;
    recorder.stop();
  };
  recorder.addEventListener("dataavailable", ({ data }) => {
    if (!data.size) return;
    bytes += data.size;
    const at = chunks++;
    saving = saving.then(() => saveVideoChunk(id, at, data)).catch(() => finish("failed"));
    if (bytes > MAX_VIDEO_BYTES * 0.95) finish("full");
  });
  recorder.addEventListener("error", () => finish("failed"));
  // The person pressed the browser's own button to stop sharing.
  picture.getVideoTracks()[0]?.addEventListener("ended", () => finish("ended"));
  const info: VideoInfo = {
    startedAt: Date.now(),
    surface: surfaceOf(picture.getVideoTracks()[0]!),
    microphone: voice !== undefined,
    page_sound: picture.getAudioTracks().length > 0,
  };
  recorder.start(1000);

  return {
    info,
    setPaused(paused) {
      for (const stream of streams) for (const track of stream.getTracks()) track.enabled = !paused;
    },
    async stop() {
      finish("ended");
      await stopped;
      await saving;
    },
  };
}
