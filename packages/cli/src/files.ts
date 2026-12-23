import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import {
  type Asset,
  addFiles,
  type ClientSettings,
  completeAsset,
  getAssetLink,
  type NewFile,
} from "@usetarsee/contract/client";
import { checkId, Failed, isPrivate, UsageError } from "./settings.ts";

const TYPES: Record<string, Pick<NewFile, "kind" | "media_type">> = {
  ".png": { kind: "screenshot", media_type: "image/png" },
  ".jpg": { kind: "screenshot", media_type: "image/jpeg" },
  ".jpeg": { kind: "screenshot", media_type: "image/jpeg" },
  ".webp": { kind: "screenshot", media_type: "image/webp" },
  ".mp4": { kind: "video", media_type: "video/mp4" },
  ".webm": { kind: "video", media_type: "video/webm" },
};
const ENDINGS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

/** Talks to the file storage. Its address holds a signature, so no error may repeat it. */
async function storage(address: string, init: RequestInit): Promise<Response> {
  const url = URL.parse(address);
  if (!url || !isPrivate(url)) throw new Failed("The server gave an unsafe address for a file.");
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(10 * 60_000),
    });
  } catch {
    throw new Failed("The file storage could not be reached.");
  }
  // 412: an earlier try has already put this file there.
  if (!response.ok && !(init.method === "PUT" && response.status === 412)) {
    throw new Failed(`The file storage answered with ${response.status}.`);
  }
  return response;
}

/** Saves one file. Its name comes from its id, never from what someone called it. */
export async function download(asset: Asset, folder: string, client: ClientSettings) {
  const ending = ENDINGS[asset.media_type];
  if (!ending) throw new Failed("This version does not know this type of file.");
  const path = join(folder, `${checkId(asset.id)}.${ending}`);
  const { url } = await getAssetLink(asset.id, { client });
  const response = await storage(url, {});
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new Failed("The download stopped halfway. Try again.");
  }
  if (bytes.length !== asset.bytes) throw new Failed("A file did not arrive whole. Try again.");
  try {
    mkdirSync(folder, { recursive: true });
    // Never writes over a file, or through a link that someone put there.
    writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (error) {
    const there = (error as NodeJS.ErrnoException).code === "EEXIST";
    throw new UsageError(
      there ? `${path} exists already. Choose another folder.` : `Cannot write to ${folder}.`,
    );
  }
  return path;
}

export interface LocalFile {
  describe: NewFile;
  bytes: Uint8Array<ArrayBuffer>;
}

/** Reads a file that should become evidence. The server checks the content again. */
export function readFile(path: string): LocalFile {
  const type = TYPES[extname(path).toLowerCase()];
  if (!type) throw new UsageError("Evidence must be a PNG, JPEG, WebP, MP4 or WebM file.");
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(readFileSync(path));
  } catch {
    throw new UsageError(`Cannot read ${path}.`);
  }
  if (bytes.length === 0) throw new UsageError(`${path} is empty.`);
  return { describe: { ...type, bytes: bytes.length } as NewFile, bytes };
}

/** Uploads files to a report and returns their ids, in the same order. */
export async function upload(
  reportId: string,
  files: LocalFile[],
  client: ClientSettings,
): Promise<string[]> {
  const made = await addFiles(reportId, { files: files.map((file) => file.describe) }, { client });
  await Promise.all(
    made.uploads.map(async ({ asset_id, index, method, url, headers }) => {
      await storage(url, { method, headers, body: files[index]!.bytes });
      await completeAsset(checkId(asset_id), { client });
    }),
  );
  return made.files.map((file) => file.id);
}
