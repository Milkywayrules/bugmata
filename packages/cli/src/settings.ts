import type { ClientSettings } from "@usetarsee/contract/client";

/** Something that the person can fix. Shown without a stack trace. */
export class UsageError extends Error {}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The server and token come from the environment, so that they are never typed into a shell history. */
export function readSettings(env: Record<string, string | undefined>): ClientSettings {
  const server = env["USETARSEE_SERVER"]?.trim();
  const token = env["USETARSEE_TOKEN"]?.trim();
  if (!server) throw new UsageError("Set USETARSEE_SERVER to the address of your server.");
  if (!token) {
    throw new UsageError("Set USETARSEE_TOKEN to a project token. You make one in the web app.");
  }
  // Never repeat the value here. This message can end up in the log of a build.
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new UsageError("USETARSEE_TOKEN has a space, a line break or another odd character.");
  }
  const url = URL.parse(server);
  if (!url || !["https:", "http:"].includes(url.protocol)) {
    throw new UsageError("USETARSEE_SERVER is not a web address.");
  }
  if (url.protocol === "http:" && !LOCAL.has(url.hostname)) {
    throw new UsageError("USETARSEE_SERVER must use https, because your token goes there.");
  }
  if (url.href !== `${url.origin}/`) {
    throw new UsageError("USETARSEE_SERVER must be only the address, without a path or a login.");
  }
  return { server: url.origin, token };
}

/** Ids become part of an address, so `../` in one could send the token somewhere else. */
export function checkId(id: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    throw new UsageError("This is not an id. An id has only letters, digits, - and _.");
  }
  return id;
}
