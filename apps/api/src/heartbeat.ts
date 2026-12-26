import { isRefusal, reasonOf } from "./check.ts";
import { log, takeErrors } from "./log.ts";

/**
 * Tells a service outside our server that a part still works. It writes to us
 * when a sign of life says that something failed, or does not come at all.
 *
 * Works with healthchecks.io and its self-hosted version. Only the name of the
 * part and the kind of error leave our server.
 */
export function createHeartbeat(config: { APP_ENV: string; HEALTHCHECKS_PING_URL?: string }) {
  if (!config.HEALTHCHECKS_PING_URL && config.APP_ENV !== "development") {
    const message = "alerts are off: HEALTHCHECKS_PING_URL is missing";
    log({ level: "warn", what: "heartbeat", message });
  }
  let worked = false;
  return async (part: string, failure?: string): Promise<boolean> => {
    if (!config.HEALTHCHECKS_PING_URL) return true;
    const address = `${config.HEALTHCHECKS_PING_URL}/${config.APP_ENV}-${part}${failure ? "/fail" : ""}`;
    try {
      const answer = await fetch(`${address}?create=1`, {
        method: "POST",
        body: failure ?? "",
        signal: AbortSignal.timeout(10_000),
      });
      if (answer.ok) {
        if (!worked) log({ level: "info", what: "heartbeat", part, message: "alerts ok" });
        worked = true;
        return true;
      }
      const result = isRefusal(answer.status) ? "refused" : "not reached";
      const message = `alerts ${result}: ${answer.status}`;
      log({ level: "warn", what: "heartbeat", part, message });
    } catch (error) {
      // The address holds a key, so it stays out of the log.
      const message = `alerts not reached: ${reasonOf(error)}`;
      log({ level: "warn", what: "heartbeat", part, message });
    }
    return false;
  };
}
export type Heartbeat = ReturnType<typeof createHeartbeat>;

/** Says that a part works, or which errors it logged since the last time. */
export async function tellErrors(heartbeat: Heartbeat, part: string): Promise<void> {
  const errors = takeErrors();
  const told = await heartbeat(part, errors?.list);
  if (!told) errors?.putBack();
}

/** An error that nobody caught ends the process, but not before someone hears of it. */
export function onCrash(heartbeat: Heartbeat, part: string): void {
  const handle = async (error: unknown) => {
    // Only the kind, because a message can quote captured data.
    const kind = error instanceof Error ? error.name : typeof error;
    const at = error instanceof Error ? error.stack?.match(/^\s+at .+$/gm)?.slice(0, 5) : undefined;
    log({ level: "error", what: "crash", part, kind, at: at?.map((line) => line.trim()) });
    await tellErrors(heartbeat, part);
    process.exit(1);
  };
  process.on("uncaughtException", handle);
  process.on("unhandledRejection", handle);
}
