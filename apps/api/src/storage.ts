import { AwsClient } from "aws4fetch";
import { isRefusal } from "./check.ts";
import type { StorageConfig } from "./config.ts";

export const UPLOAD_SECONDS = 15 * 60;
// Two calls in a row must fit into the 15 seconds that a transaction may wait.
const STORAGE_TIMEOUT = 5000;
const LINK_SECONDS = 5 * 60;

/** Files live in any S3 service. Browsers send and load them directly. */
export function createStorage(config: StorageConfig) {
  const client = new AwsClient({
    accessKeyId: config.S3_FILES_ACCESS_KEY_ID,
    secretAccessKey: config.S3_FILES_SECRET_ACCESS_KEY,
    region: config.S3_FILES_REGION,
    service: "s3",
    retries: 2,
  });
  const base = `${config.S3_FILES_ENDPOINT.replace(/\/+$/, "")}/${config.S3_FILES_BUCKET}`;
  const address = (key: string) => new URL(`${base}/${key}`);

  return {
    /**
     * Only a file of this exact size and type fits the signature, and only while
     * there is none yet. So nobody can swap a file after we checked it.
     */
    async signUpload(key: string, file: { bytes: number; mediaType: string }) {
      const url = address(key);
      url.searchParams.set("X-Amz-Expires", String(UPLOAD_SECONDS));
      const headers = { "content-type": file.mediaType, "if-none-match": "*" };
      const signed = await client.sign(url.href, {
        method: "PUT",
        headers: { ...headers, "content-length": String(file.bytes) },
        aws: { signQuery: true, allHeaders: true },
      });
      return { url: signed.url, headers };
    },

    /** The answer always carries our type, so a file can never open as a web page. */
    async signLink(key: string, mediaType: string) {
      const url = address(key);
      url.searchParams.set("X-Amz-Expires", String(LINK_SECONDS));
      url.searchParams.set("response-content-type", mediaType);
      const signed = await client.sign(url.href, { method: "GET", aws: { signQuery: true } });
      return { url: signed.url, expiresAt: new Date(Date.now() + LINK_SECONDS * 1000) };
    },

    /** Size and first bytes of a stored file, or undefined when it is not there. */
    async inspect(key: string): Promise<{ bytes: number; start: Uint8Array } | undefined> {
      const response = await client.fetch(address(key).href, {
        headers: { range: "bytes=0-63" },
        signal: AbortSignal.timeout(STORAGE_TIMEOUT),
      });
      if (response.status === 404) return undefined;
      const total = /\/(\d+)$/.exec(response.headers.get("content-range") ?? "")?.[1];
      if (response.status !== 206 || !total) {
        await response.body?.cancel();
        throw new Error(`Storage answered ${response.status} to a file check`);
      }
      return { bytes: Number(total), start: new Uint8Array(await response.arrayBuffer()) };
    },

    async remove(key: string): Promise<void> {
      const response = await client.fetch(address(key).href, {
        method: "DELETE",
        signal: AbortSignal.timeout(STORAGE_TIMEOUT),
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Storage answered ${response.status} to a delete`);
      }
    },

    /**
     * Whether the key opens this bucket. It deletes a file that never exists. So it
     * leaves nothing behind, and works with a key that may only touch files and not
     * list them. It also notices a key that may only read.
     */
    async check(): Promise<string> {
      const response = await client.fetch(address("start-check").href, {
        method: "DELETE",
        signal: AbortSignal.timeout(STORAGE_TIMEOUT),
      });
      const why = /<Code>(\w+)<\/Code>/.exec(await response.text())?.[1];
      if (response.ok || (response.status === 404 && why !== "NoSuchBucket")) return "ok";
      const answer = [response.status, why].filter(Boolean).join(" ");
      if (isRefusal(response.status)) return `refused: ${answer}`;
      throw Object.assign(new Error("Storage is not well"), { code: answer });
    },
  };
}
export type Storage = ReturnType<typeof createStorage>;
