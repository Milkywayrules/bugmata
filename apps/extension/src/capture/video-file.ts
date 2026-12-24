import {
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Output,
  WEBM,
  WebMOutputFormat,
} from "mediabunny";
import type { Draft } from "./store.ts";
import { readVideo, readVideoChunks, saveDraft, saveVideo } from "./store.ts";

/**
 * Writes the same pictures into a new file with a length and an index, which
 * browsers leave out while they record. Without them nobody can jump to a moment.
 */
export async function rewrite(
  video: Blob,
  { sound }: { sound: boolean },
): Promise<{ video: Blob; duration_ms: number }> {
  const input = new Input({ source: new BlobSource(video), formats: [WEBM] });
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const conversion = await Conversion.init({
    input,
    output,
    ...(!sound && { audio: { discard: true } }),
  });
  await conversion.execute();
  const result = new Blob([target.buffer!], { type: "video/webm" });
  const duration = await new Input({
    source: new BlobSource(result),
    formats: [WEBM],
  }).computeDuration();
  return { video: result, duration_ms: Math.round(duration * 1000) };
}

/** Puts the recorded pieces together. The draft has no video when there are none. */
export async function prepareVideo(draft: Draft): Promise<Draft> {
  if (!draft.video || draft.video.ready) return draft;
  const { video, ...others } = draft;
  if (await readVideo(draft.id)) {
    // This tab was closed right after the file was done.
    const next = { ...draft, video: { ...video, ready: true } };
    await saveDraft(next);
    return next;
  }
  const pieces = await readVideoChunks(draft.id);
  if (pieces.length === 0) {
    await saveDraft(others);
    return others;
  }
  const raw = new Blob(pieces, { type: "video/webm" });
  // When this fails, the recording itself is still good to watch.
  const better = await rewrite(raw, { sound: true }).catch((error: unknown) => {
    console.error(error);
    return { video: raw, duration_ms: video.duration_ms };
  });
  await saveVideo(draft.id, better.video);
  const next = { ...draft, video: { ...video, duration_ms: better.duration_ms, ready: true } };
  await saveDraft(next);
  return next;
}
