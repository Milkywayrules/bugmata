import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import {
  type Asset,
  addFiles,
  type ClientSettings,
  completeAsset,
  getAssetLink,
  type NewFile,
} from "@bugmata/contract/client";
import { checkId, Failed, isLocal, isPrivate, UsageError } from "./settings.ts";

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

/** How files of each type start. An ending alone would let any file leave this machine. */
const STARTS: Record<NewFile["media_type"], RegExp> = {
  "image/png": /^\x89PNG\r\n/,
  "image/jpeg": /^\xff\xd8\xff/,
  "image/webp": /^RIFF[^]{4}WEBP/,
  "video/mp4": /^[^]{4}ftyp/,
  "video/webm": /^[^]\x45\xdf\xa3/,
};

/** The most that our own server takes for a file: MAX_VIDEO_BYTES in the contract. */
export const MAX_BYTES = 200 * 1024 * 1024;

/** Talks to the file storage. Its address holds a signature, so no error may repeat it. */
async function storage(
  address: string,
  client: ClientSettings,
  init: RequestInit,
): Promise<Response> {
  const url = URL.parse(address);
  // Only a server on this machine may send us to another place on this machine.
  const allowed = url && isPrivate(url) && (!isLocal(url) || isLocal(new URL(client.server)));
  if (!allowed) throw new Failed("The server gave an unsafe address for a file.");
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

/** The same file from an earlier download, and not a link to somewhere else. */
const isSame = (path: string, bytes: Uint8Array) =>
  lstatSync(path, { throwIfNoEntry: false })?.isFile() && readFileSync(path).equals(bytes);

/** Stops one piece after the limit, so that a storage cannot fill the memory. */
async function readUpTo(response: Response, limit: number): Promise<Uint8Array> {
  const pieces: Uint8Array[] = [];
  let size = 0;
  for await (const piece of response.body ?? []) {
    pieces.push(piece);
    size += piece.length;
    if (size > limit) break;
  }
  return Buffer.concat(pieces);
}

/** Saves one file. Its name comes from its id, never from what someone called it. */
export async function download(asset: Asset, folder: string, client: ClientSettings) {
  const ending = ENDINGS[asset.media_type];
  if (!ending) throw new Failed("This version does not know this type of file.");
  // The limit below comes from the server, so it needs a limit of its own.
  if (!Number.isInteger(asset.bytes) || asset.bytes < 1 || asset.bytes > MAX_BYTES) {
    throw new Failed("The server gave an impossible size for a file.");
  }
  const path = join(folder, `${checkId(asset.id)}.${ending}`);
  const { url } = await getAssetLink(asset.id, { client });
  const response = await storage(url, client, {});
  let bytes: Uint8Array;
  try {
    bytes = await readUpTo(response, asset.bytes);
  } catch {
    throw new Failed("The download stopped halfway. Try again.");
  }
  if (bytes.length !== asset.bytes) throw new Failed("A file did not arrive whole. Try again.");
  try {
    mkdirSync(folder, { recursive: true });
    // Never writes over a file, or through a link that someone put there.
    writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (error) {
    // The folder itself can also be a file, and then there is nothing at this path.
    const there = (error as NodeJS.ErrnoException).code === "EEXIST" && existsSync(path);
    if (there && isSame(path, bytes)) return path;
    throw new UsageError(
      there
        ? `${path} exists already and is another file. Choose another folder.`
        : `Cannot write to ${folder}.`,
    );
  }
  return path;
}

/** Writes a new text file, and never over one that is there or through a link. */
export function writeNew(path: string, text: string): void {
  try {
    writeFileSync(path, text, { flag: "wx", mode: 0o600 });
  } catch (error) {
    throw new UsageError(
      (error as NodeJS.ErrnoException).code === "EEXIST"
        ? `${path} exists already. Choose another place with --to <file>.`
        : `Cannot write to ${path}.`,
    );
  }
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
  const start = String.fromCharCode(...bytes.subarray(0, 16));
  if (!STARTS[type.media_type].test(start)) {
    throw new UsageError(`${path} is not what its name says, so it was not sent.`);
  }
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
    made.uploads.map(async ({ asset_id, index, url, headers }) => {
      await storage(url, client, { method: "PUT", headers, body: files[index]!.bytes });
      await completeAsset(checkId(asset_id), { client });
    }),
  );
  return made.files.map((file) => file.id);
}
