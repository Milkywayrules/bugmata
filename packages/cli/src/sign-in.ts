import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { hostname } from "node:os";
import { win32 } from "node:path";
import { finishConnection } from "@bugmata/contract/client";
import { MAX_NAME } from "@bugmata/contract/rules";
import { Failed } from "./settings.ts";

/** Opens the default browser. When that fails, the person still has the address on screen. */
function openBrowser(address: string): void {
  const [command, ...args] =
    process.platform === "darwin"
      ? ["/usr/bin/open", address]
      : process.platform === "win32"
        ? // Not `start`, which would read `&` in the address as a new command.
          // The full path, because Windows looks in the current folder first.
          [
            win32.join(process.env["SystemRoot"] || "C:\\Windows", "System32", "rundll32.exe"),
            "url.dll,FileProtocolHandler",
            address,
          ]
        : ["xdg-open", address];
  const child = spawn(command!, args, { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

/** `text` is ours alone, so it needs no escaping. */
function answer(response: ServerResponse, status: number, text: string): Promise<void> {
  // The person closed the tab already. The sign-in still counts.
  if (response.closed || response.destroyed) return Promise.resolve();
  const nonce = randomBytes(16).toString("base64");
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'`,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    connection: "close",
  });
  return new Promise((done) => {
    response.on("close", done);
    // The code leaves the address bar, so that nobody copies or shares it.
    response.end(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<title>bugmata command line</title>
<script nonce="${nonce}">history.replaceState(null, "", "/");</script>
<p>${text}</p>
</html>
`);
  });
}

/**
 * Signs in through the browser: RFC 8252 with PKCE, as the contract describes.
 * `show` gets the address that the person has to open.
 */
export async function signIn(
  server: string,
  settings: { open: boolean; minutes: number; show: (address: string) => void },
) {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  let redirect = "";
  type Connection = Awaited<ReturnType<typeof finishConnection>>;
  const { promise, resolve, reject } = Promise.withResolvers<Connection>();
  let answered = false;

  const listener = createServer(async (request, response) => {
    const url = URL.parse(request.url ?? "", redirect);
    // Anyone on this machine can call this port, so only the right state counts.
    const ours = url?.pathname === "/callback" && url.searchParams.get("state") === state;
    if (request.method !== "GET" || !ours || answered) {
      await answer(response, 404, "There is nothing here.");
      return;
    }
    answered = true;
    // From here on, giving up could lose a token that the server has just made.
    clearTimeout(timer);
    try {
      // Another server could pass our request on, and so get a code that is worth something
      // elsewhere (RFC 9207). A code goes only to the server that we asked.
      if (url.searchParams.get("iss") !== server) {
        throw new Failed(
          `The answer did not come from ${server}, so nothing was sent. Check the address.`,
        );
      }
      const code = url.searchParams.get("code");
      if (!code) throw new Failed("The sign-in was refused in the browser.");
      const connection = await finishConnection(
        { code, code_verifier: verifier, redirect_uri: redirect },
        { client: { server } },
      );
      await answer(
        response,
        200,
        "You're signed in to the bugmata command line. You can close this window.",
      );
      resolve(connection);
    } catch (error) {
      await answer(
        response,
        400,
        "The sign-in didn't work. Your terminal says why. You can close this window.",
      );
      reject(error);
    }
  });
  const timer = setTimeout(
    () => reject(new Failed("Nobody answered in the browser. Run the command again.")),
    settings.minutes * 60_000,
  );
  try {
    await new Promise<void>((done, failed) => {
      listener.once("error", () => failed(new Failed("This machine allows no local port.")));
      listener.listen(0, "127.0.0.1", done);
    });
    redirect = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/callback`;
    const page = new URL("/connect", server);
    page.search = new URLSearchParams({
      client: "cli",
      redirect_uri: redirect,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      name: `CLI on ${hostname()}`.slice(0, MAX_NAME),
    }).toString();
    settings.show(page.href);
    if (settings.open) openBrowser(page.href);
    return await promise;
  } finally {
    clearTimeout(timer);
    listener.close();
    listener.closeAllConnections();
  }
}
