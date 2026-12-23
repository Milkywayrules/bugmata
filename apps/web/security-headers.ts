/**
 * What the server of the built files must send with every page. The app shows text
 * from unknown pages, so a mistake in it must not be able to run a script or send
 * anything to another address.
 */
export const securityHeaders = (storageOrigin: string) => ({
  "content-security-policy": [
    "default-src 'self'",
    // A person who hands over a fix sends files straight to the storage.
    `connect-src 'self' ${storageOrigin}`,
    `img-src 'self' ${storageOrigin}`,
    `media-src 'self' ${storageOrigin}`,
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
});
