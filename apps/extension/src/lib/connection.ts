import {
  ApiError,
  type ClientSettings,
  finishConnection,
  revokeThisToken,
} from "@usetarsee/contract/client";
import { browser } from "wxt/browser";

/** The project that this browser sends its reports to. */
export interface Connection {
  server: string;
  token: string;
  project: { id: string; name: string };
  expires_at: string;
}

/** Something that the person can read and act on. */
export class ConnectProblem extends Error {}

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
export async function connect(server: string): Promise<Connection> {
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
    // Both browsers only give a text here, also when the person closed the window.
    throw new ConnectProblem("The sign-in window closed before it was done. Please try again.");
  }
  const back = new URL(answer ?? redirect_uri).searchParams;
  if (back.get("state") !== state) {
    throw new ConnectProblem("That answer did not belong to this sign-in. Please try again.");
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
  await inStore("readwrite", (store) => store.put(connection, "current"));
  if (earlier) await revoke(earlier).catch(() => {});
  return connection;
}

export const clientFor = ({ server, token }: Connection): ClientSettings => ({ server, token });

async function revoke(connection: Connection): Promise<void> {
  try {
    await revokeThisToken({ client: clientFor(connection) });
  } catch (error) {
    // The token had already stopped working, which is what we want.
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
}

/** Forgets the connection here in any case. Says whether the server stopped the token too. */
export async function disconnect(connection: Connection): Promise<{ stopped: boolean }> {
  const stopped = await revoke(connection).then(
    () => true,
    () => false,
  );
  await inStore("readwrite", (store) => store.delete("current"));
  return { stopped };
}
