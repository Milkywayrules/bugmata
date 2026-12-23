import { MAX_SCREENSHOT_BYTES, MAX_VIDEO_BYTES, mediaTypeOf } from "@usetarsee/contract";
import { addFiles, completeAsset, type NewFile } from "@usetarsee/contract/client";

/** For the file dialog. The server checks the content of each file. */
export const ACCEPTED = "image/png,image/jpeg,image/webp,video/mp4,video/webm";

// A second try after an error must not send the same files again.
const sent = new WeakMap<File, { reportId: string; id: string }>();

async function describe(file: File): Promise<NewFile> {
  const type = mediaTypeOf(new Uint8Array(await file.slice(0, 64).arrayBuffer()));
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

/** Attaches files to a report, and gives back their ids in the same order. */
export async function uploadFiles(reportId: string, files: readonly File[]): Promise<string[]> {
  const waiting = files.filter((file) => sent.get(file)?.reportId !== reportId);
  if (waiting.length > 0) {
    // All of them first, so that a wrong one stops the rest before anything is sent.
    const described = await Promise.all(waiting.map(describe));
    const { uploads } = await addFiles(reportId, { files: described });
    await Promise.all(
      uploads.map(async ({ index, asset_id, url, method, headers }) => {
        const file = waiting[index];
        if (!file) throw new Error("The server asked for a file that is not here.");
        const answer = await fetch(url, {
          method,
          headers,
          body: file,
          credentials: "omit",
        }).catch(() => undefined);
        // 412 says that it is already there.
        if (!answer || (!answer.ok && answer.status !== 412)) {
          throw new Error(`“${file.name}” could not be sent. Check your connection and try again.`);
        }
        await completeAsset(asset_id);
        sent.set(file, { reportId, id: asset_id });
      }),
    );
  }
  return files.map((file) => {
    const id = sent.get(file)?.id;
    if (!id) throw new Error(`“${file.name}” did not arrive. Try again.`);
    return id;
  });
}
