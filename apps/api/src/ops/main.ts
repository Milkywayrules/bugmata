// Looks after a server: backups, tests of them, and a look at the site from outside.
//   bun src/ops/main.ts                    runs for ever
//   bun src/ops/main.ts backup             makes one backup now
//   bun src/ops/main.ts restore <file>     puts it into the empty DB_ADMIN_URL
//   bun src/ops/main.ts backup-key         makes a new BACKUP_ENCRYPTION_KEY
import { generateHybridIdentity } from "age-encryption";
import { readOpsConfig, settingsOrStop } from "../config.ts";
import { createHeartbeat } from "../heartbeat.ts";
import { log } from "../log.ts";
import { retry } from "../retry.ts";
import { onStop } from "../stop.ts";
import { backUp, clearMyTempFolders, clearTempFolders, storedBackup } from "./backup.ts";
import { countRows, withClient } from "./postgres.ts";
import { endAllAccess, restore } from "./restore.ts";

const MINUTE = 60_000;

async function checkSite(address: string): Promise<void> {
  // The way through the proxy, like everyone else.
  for (const path of ["/", "/api/health"]) {
    const answer = await fetch(address + path, { signal: AbortSignal.timeout(15_000) });
    if (!answer.ok) throw new Error(`${path} answered ${answer.status}`);
  }
}

async function run() {
  const config = settingsOrStop(readOpsConfig);
  const heartbeat = createHeartbeat(config);

  /** Never stops for an error. The next round tries again. */
  const every = async (minutes: number, part: string, work: () => Promise<unknown>) => {
    for (;;) {
      const started = Date.now();
      try {
        await work();
        await heartbeat(part);
      } catch (error) {
        log({ level: "error", what: part, message: (error as Error).message });
        await heartbeat(part, "It failed. The log of ops says why.");
      }
      await Bun.sleep(Math.max(MINUTE, started + minutes * MINUTE - Date.now()));
    }
  };

  log({
    level: "info",
    what: "started",
    part: "ops",
    env: config.APP_ENV,
    commit: config.APP_COMMIT,
  });
  // A new server needs a moment until the worker has made the tables.
  const ready = () => withClient(config.DB_BACKUP_URL, countRows);
  await retry(ready, 5).catch(() => undefined);
  await retry(() => checkSite(config.APP_PUBLIC_URL), 2).catch(() => undefined);
  void every(5, "site", () => checkSite(config.APP_PUBLIC_URL));
  void every(60, "backup", () => backUp(config));
}

const [command, file] = process.argv.slice(2);
onStop(clearMyTempFolders);
if (command === undefined) {
  await clearTempFolders();
  await run();
} else if (command === "backup") {
  await backUp(settingsOrStop(readOpsConfig));
} else if (command === "backup-key") {
  console.log(await generateHybridIdentity());
} else if (command === "restore" && file) {
  const admin = process.env["DB_ADMIN_URL"];
  if (!admin) throw new Error("Set DB_ADMIN_URL to the empty database.");
  const config = settingsOrStop(readOpsConfig);
  const stored = storedBackup(config, file);
  if (!stored) throw new Error("No second place for backups is set.");
  await restore(stored, config.BACKUP_ENCRYPTION_KEY, admin);
  await endAllAccess(admin);
  console.log("Restored. Now start the worker, which gives the roles their passwords.");
} else {
  console.error("Use: main.ts [backup | restore <file> | backup-key]");
  process.exit(2);
}
