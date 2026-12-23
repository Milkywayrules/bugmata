import type { ClientSettings } from "@usetarsee/contract/client";

/** Something that the person can fix. Shown without a stack trace. */
export class UsageError extends Error {}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The server and token come from the environment, so that they are never typed into a shell history. */
export function readSettings(env: Record<string, string | undefined>): ClientSettings {
  const { USETARSEE_SERVER: server, USETARSEE_TOKEN: token } = env;
  if (!server) throw new UsageError("Set USETARSEE_SERVER to the address of your server.");
  if (!token) {
    throw new UsageError("Set USETARSEE_TOKEN to a project token. You make one in the web app.");
  }
  const url = URL.parse(server);
  if (!url || !["https:", "http:"].includes(url.protocol)) {
    throw new UsageError("USETARSEE_SERVER is not a web address.");
  }
  if (url.protocol === "http:" && !LOCAL.has(url.hostname)) {
    throw new UsageError("USETARSEE_SERVER must use https, because your token goes there.");
  }
  return { server: url.origin, token };
}
