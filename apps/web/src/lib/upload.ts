import {
  ALREADY_UPLOADED,
  FILE_ENDINGS,
  MAX_FILES,
  MAX_SCREENSHOT_BYTES,
  MAX_VIDEO_BYTES,
  MEDIA_TYPE_BYTES,
  mediaTypeOf,
} from "@bugmata/contract/rules";
import {
  addFiles,
  ApiError,
  completeAsset,
  type NewFile,
  type Upload,
} from "@bugmata/contract/client";

/** For the file dialog. The server checks the content of each file. */
export const ACCEPTED = Object.keys(FILE_ENDINGS).join(",");

interface Sending {
  reportId: string;
  upload: Upload;
  step: "send" | "complete" | "done";
}
// How far each file got. A second try goes on from there, and sends nothing twice.
const known = new WeakMap<File, Sending>();

async function describe(file: File): Promise<NewFile> {
  const type = mediaTypeOf(new Uint8Array(await file.slice(0, MEDIA_TYPE_BYTES).arrayBuffer()));
  if (!type) {
    throw new Error(`“${file.name}” is not a PNG, JPEG, WebP, MP4 or WebM file.`);
  }
  const isVideo = type === "video/mp4" || type === "video/webm";
  const limit = isVideo ? MAX_VIDEO_BYTES : MAX_SCREENSHOT_BYTES;
  if (file.size > limit) {
    throw new Error(`“${file.name}” is larger than ${limit / 1024 / 1024} MB.`);
  }
  return isVideo
    ? { kind: "video", media_type: type, bytes: file.size }
    : { kind: "screenshot", media_type: type, bytes: file.size };
}

/** Refuses files that the server would refuse. Call it for all files before the first is sent. */
export async function checkFiles(files: readonly File[]): Promise<void> {
  if (files.length > MAX_FILES) throw new Error(`At most ${MAX_FILES} files fit.`);
  await Promise.all(files.map(describe));
}

async function send(file: File, sending: Sending) {
  const { upload } = sending;
  if (sending.step === "send") {
    const answer = await fetch(upload.url, {
      method: upload.method,
      headers: upload.headers,
      body: file,
      credentials: "omit",
    }).catch(() => undefined);
    if (!answer?.ok && answer?.status !== ALREADY_UPLOADED) {
      // The storage said no, for example because the address is too old. Ask for a new one.
      if (answer && answer.status < 500) known.delete(file);
      throw new Error(`“${file.name}” could not be sent. Check your connection and try again.`);
    }
    sending.step = "complete";
  }
  if (sending.step === "complete") {
    try {
      await completeAsset(upload.asset_id);
    } catch (error) {
      // It did not arrive whole, or the server has given up on it.
      if (error instanceof ApiError && ["upload_incomplete", "not_found"].includes(error.code)) {
        known.delete(file);
      }
      throw error;
    }
    sending.step = "done";
  }
}

/** Attaches files to a report, and gives back their ids in the same order. */
export async function uploadFiles(reportId: string, files: readonly File[]): Promise<string[]> {
  const fresh = files.filter((file) => known.get(file)?.reportId !== reportId);
  if (fresh.length > 0) {
    const described = await Promise.all(fresh.map(describe));
    const { uploads } = await addFiles(reportId, { files: described });
    for (const upload of uploads) {
      const file = fresh[upload.index];
      if (file) known.set(file, { reportId, upload, step: "send" });
    }
  }
  const sendings = files.map((file) => {
    const sending = known.get(file);
    if (!sending) throw new Error(`“${file.name}” was not accepted. Try again.`);
    return sending;
  });
  // Waits for all of them, because a second try must not overtake a file that is still on its way.
  const results = await Promise.allSettled(
    sendings.map((sending, at) => send(files[at]!, sending)),
  );
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  return sendings.map(({ upload }) => upload.asset_id);
}
