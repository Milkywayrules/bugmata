import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { checkServer, isToken } from "./settings.ts";

/** What sign-in through the browser leaves on this machine. */
export interface Stored {
  server: string;
  token: string;
  expires_at: string;
}
type Env = Record<string, string | undefined>;

function folder(env: Env): string {
  const [set, usual] =
    process.platform === "win32"
      ? [env["APPDATA"], join(homedir(), "AppData", "Roaming")]
      : [env["XDG_CONFIG_HOME"], join(homedir(), ".config")];
  // A relative path would mean the current folder, which can be a stranger's repository.
  return join(set && isAbsolute(set) ? set : usual, "usetarsee");
}
const fileIn = (env: Env) => join(folder(env), "sign-in.json");

/** The sign-in on this machine, or undefined when there is none that we can use. */
export function readStored(env: Env): Stored | undefined {
  try {
    const { server, token, expires_at } = JSON.parse(readFileSync(fileIn(env), "utf8"));
    if (typeof token !== "string" || !isToken(token)) return undefined;
    return { server: checkServer(server, "The stored server"), token, expires_at: `${expires_at}` };
  } catch {
    return undefined;
  }
}

/** Only this user can read the file. It is never half written, because it is moved into place. */
export function writeStored(env: Env, stored: Stored): void {
  mkdirSync(folder(env), { recursive: true, mode: 0o700 });
  const part = join(folder(env), `sign-in.${crypto.randomUUID()}.part`);
  try {
    writeFileSync(part, JSON.stringify(stored), { mode: 0o600, flag: "wx" });
    renameSync(part, fileIn(env));
  } finally {
    rmSync(part, { force: true });
  }
}

export const removeStored = (env: Env) => rmSync(fileIn(env), { force: true });
