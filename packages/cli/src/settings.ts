import type { ClientSettings } from "@bugmata/contract/client";
import { isId } from "@bugmata/contract/rules";
import { readStored } from "./stored.ts";

/** Something that the person can fix. Shown without a stack trace. */
export class UsageError extends Error {}
/** The command was right, but it did not work. */
export class Failed extends Error {}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isLocal = (url: URL) => LOCAL.has(url.hostname);

/** Whether it is safe to send something private to this address. */
export const isPrivate = (url: URL) =>
  url.protocol === "https:" || (url.protocol === "http:" && isLocal(url));

/** The address of a server, or a reason why it cannot be one. */
export function checkServer(server: string, name: string): string {
  const url = URL.parse(server.trim());
  if (!url || !["https:", "http:"].includes(url.protocol)) {
    throw new UsageError(`${name} is not a web address.`);
  }
  if (!isPrivate(url)) {
    throw new UsageError(`${name} must use https, because your token goes there.`);
  }
  if (url.href !== `${url.origin}/`) {
    throw new UsageError(`${name} must be only the address, without a path or a login.`);
  }
  return url.origin;
}

/** A token becomes part of a header, so an odd character could break it. */
export const isToken = (token: string) => /^[\x21-\x7e]+$/.test(token);

/** Settings from the environment win, for CI and cloud sessions. Otherwise the sign-in counts. */
export function readSettings(env: Record<string, string | undefined>): ClientSettings {
  const given = env["BUGMATA_SERVER"]?.trim();
  const token = env["BUGMATA_TOKEN"]?.trim();
  const server = given ? checkServer(given, "BUGMATA_SERVER") : undefined;
  if (token) {
    if (!server) throw new UsageError("Set BUGMATA_SERVER to the address of your server.");
    // Never repeat the value here. This message can end up in the log of a build.
    if (!isToken(token)) {
      throw new UsageError("BUGMATA_TOKEN has a space, a line break or another odd character.");
    }
    return { server, token };
  }
  const stored = readStored(env);
  if (!stored) {
    throw new UsageError(
      "You are not signed in. Run: bugmata sign-in --server <address>\n" +
        "Without a browser on this machine, make a token in the web app and set BUGMATA_SERVER and BUGMATA_TOKEN.",
    );
  }
  // Otherwise a changed setting could send the token to a server that it was not made for.
  if (server && server !== stored.server) {
    throw new UsageError(
      "BUGMATA_SERVER is not the server where you signed in. Unset it, or sign in there.",
    );
  }
  return { server: stored.server, token: stored.token };
}

/** Ids become part of an address, so `../` in one could send the token somewhere else. */
export function checkId(id: string): string {
  if (!isId(id)) {
    throw new UsageError("This is not an id. An id has only letters, digits, - and _.");
  }
  return id;
}
