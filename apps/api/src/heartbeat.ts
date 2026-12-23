import { log } from "./log.ts";

/**
 * Tells a service outside our server that a part still works. It writes to us
 * when a sign of life says that something failed, or does not come at all.
 *
 * Works with healthchecks.io and its self-hosted version. Only the name of the
 * part and the kind of error leave our server.
 */
export function createHeartbeat(config: { APP_ENV: string; HEARTBEAT_URL?: string }) {
  return async (part: string, failure?: string): Promise<void> => {
    if (!config.HEARTBEAT_URL) return;
    const address = `${config.HEARTBEAT_URL}/${config.APP_ENV}-${part}${failure ? "/fail" : ""}`;
    try {
      const answer = await fetch(`${address}?create=1`, {
        method: "POST",
        body: failure ?? "",
        signal: AbortSignal.timeout(10_000),
      });
      if (!answer.ok) throw new Error(`Answer ${answer.status}`);
    } catch (error) {
      // The address holds a key, so it stays out of the log.
      const { name } = error as Error;
      log({ level: "warn", what: "heartbeat", part, reason: name });
    }
  };
}
export type Heartbeat = ReturnType<typeof createHeartbeat>;
