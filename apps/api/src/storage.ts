import { AwsClient } from "aws4fetch";
import type { StorageConfig } from "./config.ts";

const UPLOAD_SECONDS = 15 * 60;
const LINK_SECONDS = 5 * 60;

/** Files live in any S3 service. Browsers send and load them directly. */
export function createStorage(config: StorageConfig) {
  const client = new AwsClient({
    accessKeyId: config.S3_ACCESS_KEY_ID,
    secretAccessKey: config.S3_SECRET_ACCESS_KEY,
    region: config.S3_REGION,
    service: "s3",
    retries: 2,
  });
  const base = `${config.S3_ENDPOINT.replace(/\/+$/, "")}/${config.S3_BUCKET}`;
  const address = (key: string) => new URL(`${base}/${key}`);

  return {
    /** Only a file of this exact size and type fits the signature. */
    async signUpload(key: string, file: { bytes: number; mediaType: string }) {
      const url = address(key);
      url.searchParams.set("X-Amz-Expires", String(UPLOAD_SECONDS));
      const signed = await client.sign(url.href, {
        method: "PUT",
        headers: { "content-type": file.mediaType, "content-length": String(file.bytes) },
        aws: { signQuery: true, allHeaders: true },
      });
      return { url: signed.url, headers: { "content-type": file.mediaType } };
    },

    /** The answer always carries our type, so a file can never open as a web page. */
    async signLink(key: string, mediaType: string) {
      const url = address(key);
      url.searchParams.set("X-Amz-Expires", String(LINK_SECONDS));
      url.searchParams.set("response-content-type", mediaType);
      const signed = await client.sign(url.href, { method: "GET", aws: { signQuery: true } });
      return { url: signed.url, expiresAt: new Date(Date.now() + LINK_SECONDS * 1000) };
    },

    /** Size of a stored file, or undefined when it is not there. */
    async size(key: string): Promise<number | undefined> {
      const response = await client.fetch(address(key).href, {
        method: "HEAD",
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`Storage answered ${response.status} to a size check`);
      return Number(response.headers.get("content-length"));
    },

    async remove(key: string): Promise<void> {
      const response = await client.fetch(address(key).href, {
        method: "DELETE",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Storage answered ${response.status} to a delete`);
      }
    },
  };
}
export type Storage = ReturnType<typeof createStorage>;
