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
import {
  ALREADY_UPLOADED,
  FILE_ENDINGS,
  MAX_SCREENSHOT_BYTES,
  MAX_VIDEO_BYTES,
  mediaTypeOf,
} from "@bugmata/contract/rules";
import { checkId, Failed, isLocal, isPrivate, UsageError } from "./settings.ts";

const endingOf = (type: string) => (FILE_ENDINGS as Record<string, string | undefined>)[type];

/** A video can be large, and the line slow. */
const STORAGE_TIMEOUT = 10 * 60_000;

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
      signal: AbortSignal.timeout(STORAGE_TIMEOUT),
    });
  } catch {
    throw new Failed("The file storage could not be reached.");
  }
  if (!response.ok && !(init.method === "PUT" && response.status === ALREADY_UPLOADED)) {
    throw new Failed(`The file storage answered with ${response.status}.`);
  }
  return response;
}

/** The same file from an earlier download, and not a link to somewhere else. */
const isSame = (path: string, bytes: Uint8Array) =>
  lstatSync(path, { throwIfNoEntry: false })?.isFile() && readFileSync(path).equals(bytes);

/** Saves one file. Its name comes from its id, never from what someone called it. */
export async function download(asset: Asset, folder: string, client: ClientSettings) {
  const ending = endingOf(asset.media_type);
  if (!ending) throw new Failed("This version does not know this type of file.");
  const path = join(folder, `${checkId(asset.id)}.${ending}`);
  const { url } = await getAssetLink(asset.id, { client });
  const response = await storage(url, client, {});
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

/** Reads a file that should become evidence, and refuses what the server would refuse. */
export function readFile(path: string): LocalFile {
  const ending = extname(path).toLowerCase().slice(1).replace("jpeg", "jpg");
  if (!Object.values(FILE_ENDINGS).includes(ending))
    throw new UsageError("Evidence must be a PNG, JPEG, WebP, MP4 or WebM file.");
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(readFileSync(path));
  } catch {
    throw new UsageError(`Cannot read ${path}.`);
  }
  if (bytes.length === 0) throw new UsageError(`${path} is empty.`);
  // An ending alone would let any file leave this machine.
  const type = mediaTypeOf(bytes);
  if (!type || endingOf(type) !== ending) {
    throw new UsageError(`${path} is not what its name says, so it was not sent.`);
  }
  const kind = type.startsWith("video/") ? "video" : "screenshot";
  const most = kind === "video" ? MAX_VIDEO_BYTES : MAX_SCREENSHOT_BYTES;
  if (bytes.length > most) {
    throw new UsageError(`${path} is larger than ${most / 1024 / 1024} MB.`);
  }
  return { describe: { kind, media_type: type, bytes: bytes.length } as NewFile, bytes };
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
