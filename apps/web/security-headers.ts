/**
 * What the server of the built files must send with every page. The app shows text
 * from unknown pages, so a mistake in it must not be able to run a script or send
 * anything to another address. Others can have buckets on the same host, so the
 * policy names ours, with a slash at the end.
 */
export function securityHeaders(env: Record<string, string | undefined>) {
  const { S3_ENDPOINT, S3_BUCKET } = env;
  if (!S3_ENDPOINT || !S3_BUCKET) throw new Error("S3_ENDPOINT or S3_BUCKET is missing");
  const storage = `${S3_ENDPOINT.replace(/\/+$/, "")}/${S3_BUCKET}/`;
  return {
    "content-security-policy": [
      "default-src 'self'",
      // A person who hands over a fix sends files straight to the storage.
      `connect-src 'self' ${storage}`,
      `img-src 'self' ${storage}`,
      `media-src 'self' ${storage}`,
      // Base UI places popups with inline styles.
      "style-src 'self' 'unsafe-inline'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
    "cross-origin-opener-policy": "same-origin",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  };
}
