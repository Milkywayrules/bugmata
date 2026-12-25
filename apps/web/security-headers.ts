/**
 * What the server of the built files must send with every page. The app shows text
 * from unknown pages, so a mistake in it must not be able to run a script or send
 * anything to another address. Others can have buckets on the same host, so the
 * policy names ours, with a slash at the end.
 */
export function securityHeaders(env: Record<string, string | undefined>) {
  const { APP_ENV, S3_FILES_ENDPOINT = "", S3_FILES_BUCKET = "" } = env;
  // A space, a semicolon or a star could let in other addresses, and this is public.
  const address =
    APP_ENV === "development" ? /^https?:\/\/[^\s;,?#*@]+$/ : /^https:\/\/[^\s;,?#*@]+$/;
  if (!address.test(S3_FILES_ENDPOINT) || !URL.canParse(S3_FILES_ENDPOINT)) {
    throw new Error("S3_FILES_ENDPOINT is missing or is not an https address");
  }
  if (!/^[\w.-]+$/.test(S3_FILES_BUCKET))
    throw new Error("S3_FILES_BUCKET is missing or is not a name");
  const storage = `${S3_FILES_ENDPOINT.replace(/\/+$/, "")}/${S3_FILES_BUCKET}/`;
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
