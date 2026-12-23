import {
  ApiError,
  type ClientSettings,
  finishConnection,
  revokeThisToken,
} from "@usetarsee/contract/client";
import { browser } from "wxt/browser";
import { readSites } from "../capture/store.ts";

/** The project that this browser sends its reports to. */
export interface Connection {
  server: string;
  token: string;
  project: { id: string; name: string };
  expires_at: string;
}

/** Something that the person can read and act on. */
export class ConnectProblem extends Error {}

// A channel does not hear itself, so only the other open pages get the news.
const changes = new BroadcastChannel("connection");
export function onChangeElsewhere(read: () => void): () => void {
  changes.addEventListener("message", read);
  return () => changes.removeEventListener("message", read);
}

// Kept in IndexedDB and not in `storage.local`: code that we put into a web page
// can read `storage.local`, and it must never see the token.
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("usetarsee", 1);
    request.addEventListener("upgradeneeded", () => request.result.createObjectStore("connection"));
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("connection", mode);
      const request = work(transaction.objectStore("connection"));
      transaction.addEventListener("complete", () => resolve(request.result));
      transaction.addEventListener("abort", () => reject(transaction.error));
    });
  } finally {
    database.close();
  }
}

async function save(connection: Connection | undefined): Promise<void> {
  if (connection) await inStore("readwrite", (store) => store.put(connection, "current"));
  else await inStore("readwrite", (store) => store.delete("current"));
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- only for windows
  changes.postMessage("changed");
}

export async function readConnection(): Promise<Connection | undefined> {
  const saved = await inStore<Connection | undefined>("readonly", (store) => store.get("current"));
  if (saved && Date.parse(saved.expires_at) <= Date.now()) return undefined;
  return saved;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const secret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

const BROWSER_NAME = import.meta.env.FIREFOX ? "Firefox" : "Chrome";

/** Sign-in through the browser. The steps are in the README of packages/contract. */
export async function connect(
  server: string,
): Promise<{ connection: Connection; earlierStopped: boolean }> {
  const redirect_uri = browser.identity.getRedirectURL();
  const state = secret();
  const code_verifier = secret();
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code_verifier));
  const page = new URL("/connect", server);
  page.search = new URLSearchParams({
    client: "extension",
    redirect_uri,
    state,
    code_challenge: base64url(new Uint8Array(hash)),
    name: `${BROWSER_NAME} extension`,
  }).toString();

  let answer: string | undefined;
  try {
    answer = await browser.identity.launchWebAuthFlow({ url: page.href, interactive: true });
  } catch {
    // Both browsers give the same error when the window was closed and when nothing answered.
    throw new ConnectProblem(
      "The sign-in did not finish. Check the address, and keep the window open until you are done.",
    );
  }
  const back = new URL(answer ?? redirect_uri).searchParams;
  if (back.get("state") !== state) {
    throw new ConnectProblem("That answer did not belong to this sign-in. Please try again.");
  }
  // A hostile server can pass this sign-in on to a real one, to be sent a code that works there.
  if (back.get("iss") !== server) {
    throw new ConnectProblem("The answer came from another server, so nothing was sent to it.");
  }
  const code = back.get("code");
  if (!code) throw new ConnectProblem("You chose not to connect. Nothing has changed.");

  const {
    token,
    secret: value,
    project,
  } = await finishConnection({ code, code_verifier, redirect_uri }, { client: { server } });
  const connection: Connection = {
    server,
    token: value,
    project: { id: project.id, name: project.name },
    expires_at: token.expires_at,
  };
  const earlier = await readConnection();
  await save(connection);
  const earlierStopped = !earlier || (await revoke(earlier));
  await dropAccess();
  return { connection, earlierStopped };
}

export const clientFor = ({ server, token }: Connection): ClientSettings => ({ server, token });

/** Says whether the token no longer works. */
async function revoke(connection: Connection): Promise<boolean> {
  try {
    // Goes on when the person closes the tab.
    await revokeThisToken({ client: clientFor(connection), keepalive: true });
    return true;
  } catch (error) {
    // The token had already stopped working, which is what we want.
    return error instanceof ApiError && error.status === 401;
  }
}

const originsOf = (server: string) => {
  const { protocol, hostname } = new URL(server);
  return { origins: [`${protocol}//${hostname}/*`] };
};

/** The browser only asks right after a click, so nothing may wait before this. */
export const askForAccess = (server: string) => browser.permissions.request(originsOf(server));

/** Gives back every permission except those for the saved server and the sites that QA records. */
export async function dropAccess(): Promise<void> {
  const current = await readConnection();
  const needed = [...(await readSites()), ...(current ? originsOf(current.server).origins : [])];
  const { origins = [] } = await browser.permissions.getAll();
  for (const origin of origins.filter((each) => !needed.includes(each))) {
    // Fails in the test build, where this permission is not optional.
    await browser.permissions.remove({ origins: [origin] }).catch(() => {});
  }
}

/** Forgets the connection here in any case. Says whether the server stopped the token too. */
export async function disconnect(): Promise<{ stopped: boolean }> {
  // Another tab may have connected again, so what counts is the saved one. It is
  // forgotten first, because the person may close the tab while the server is slow.
  const current = await readConnection();
  await save(undefined);
  if (!current) return { stopped: true };
  const stopped = await revoke(current);
  await dropAccess();
  return { stopped };
}
