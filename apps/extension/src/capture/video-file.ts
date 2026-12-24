import {
  BlobSource,
  BufferTarget,
  Conversion,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Output,
  WEBM,
  WebMOutputFormat,
} from "mediabunny";
import type { Draft, VideoPiece } from "./store.ts";
import { readVideo, readVideoPieces, saveDraft, saveVideo } from "./store.ts";

/** The same pictures, without what was heard. */
export async function withoutSound(video: Blob): Promise<Blob> {
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const conversion = await Conversion.init({
    input: read([video]),
    output,
    audio: { discard: true },
  });
  await conversion.execute();
  return new Blob([target.buffer!], { type: "video/webm" });
}

async function measure(video: Blob): Promise<{ video: Blob; duration_ms: number }> {
  const duration = await read([video]).computeDuration();
  return { video, duration_ms: Math.round(duration * 1000) };
}

const read = (data: Blob[]) =>
  new Input({ source: new BlobSource(new Blob(data, { type: "video/webm" })), formats: [WEBM] });

/** One black picture that needs no other picture before it. */
async function blackPicture(config: VideoDecoderConfig): Promise<EncodedPacket | undefined> {
  const { codec, codedWidth: width = 0, codedHeight: height = 0 } = config;
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d", { alpha: false })!.fillRect(0, 0, width, height);
  let packet: EncodedPacket | undefined;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      packet = EncodedPacket.fromEncodedChunk(chunk);
    },
    error: console.error,
  });
  encoder.configure({ codec, width, height });
  const frame = new VideoFrame(canvas, { timestamp: 0 });
  encoder.encode(frame, { keyFrame: true });
  frame.close();
  await encoder.flush();
  encoder.close();
  return packet;
}

/**
 * Makes one file of the parts, each at its own time. Where a part ends, the picture
 * turns black until the next one. The pictures themselves are not changed. The file
 * gets a length and an index, which browsers leave out while they record. Without
 * them nobody can jump to a moment.
 */
export async function join(pieces: VideoPiece[]): Promise<Blob | undefined> {
  const parts = [...Map.groupBy(pieces, ({ from }) => from)].map(([from, own]) => ({
    from: from / 1000,
    to: own.at(-1)!.to / 1000,
    data: own.map(({ data }) => data).filter(({ size }) => size > 0),
  }));
  const filled = parts.find(({ data }) => data.length > 0);
  if (!filled) return undefined;
  const first = read(filled.data);
  const [firstPicture, firstSound] = [
    await first.getPrimaryVideoTrack(),
    await first.getPrimaryAudioTrack(),
  ];
  const pictureConfig = await firstPicture?.getDecoderConfig();
  if (!firstPicture?.codec || !pictureConfig) return undefined;
  const soundConfig = await firstSound?.getDecoderConfig();

  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const picture = new EncodedVideoPacketSource(firstPicture.codec);
  output.addVideoTrack(picture);
  const sound = firstSound?.codec ? new EncodedAudioPacketSource(firstSound.codec) : undefined;
  if (sound) output.addAudioTrack(sound);
  await output.start();

  const black = parts.length > 1 ? await blackPicture(pictureConfig).catch(console.error) : null;
  const last = { picture: -1, sound: -1 };
  const addPicture = async (packet: EncodedPacket, timestamp: number) => {
    if (timestamp <= last.picture) return;
    last.picture = timestamp;
    await picture.add(packet.clone({ timestamp }), { decoderConfig: pictureConfig });
  };
  const copy = async (part: { from: number; data: Blob[] }) => {
    const input = read(part.data);
    const pictures = await input.getPrimaryVideoTrack();
    const sounds = await input.getPrimaryAudioTrack();
    if (pictures) {
      for await (const packet of new EncodedPacketSink(pictures).packets()) {
        await addPicture(packet, part.from + packet.timestamp);
      }
    }
    if (!sounds || !sound || !soundConfig) return;
    for await (const packet of new EncodedPacketSink(sounds).packets()) {
      const timestamp = part.from + packet.timestamp;
      if (timestamp <= last.sound) continue;
      last.sound = timestamp;
      await sound.add(packet.clone({ timestamp }), { decoderConfig: soundConfig });
    }
  };
  for (const [at, part] of parts.entries()) {
    // A broken part must not cost the others.
    if (part.data.length > 0) await copy(part).catch(console.error);
    const next = parts[at + 1];
    if (!next || !black) continue;
    // Twice, so that the time in between counts when the video ends in black.
    await addPicture(black, Math.max(part.to, last.picture + 0.001));
    await addPicture(black, next.from - 0.001);
  }
  await output.finalize();
  return new Blob([target.buffer!], { type: "video/webm" });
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
  const pieces = await readVideoPieces(draft.id);
  const start = pieces.find(({ data }) => data.size > 0);
  if (!start) {
    await saveDraft(others);
    return others;
  }
  const better = await join(pieces)
    .then((whole) => whole && measure(whole))
    .catch(console.error);
  // When that fails, the first part is still good to watch as it is.
  const raw = pieces.filter(({ from }) => from === start.from).map(({ data }) => data);
  await saveVideo(draft.id, better?.video ?? new Blob(raw, { type: "video/webm" }));
  const duration_ms = better?.duration_ms ?? video.duration_ms;
  const next = { ...draft, video: { ...video, duration_ms, ready: true } };
  await saveDraft(next);
  return next;
}
