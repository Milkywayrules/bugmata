import { log } from "./log.ts";
import { retry } from "./retry.ts";

/**
 * Whether an answer means that our key or address is wrong. A server that is busy
 * or down for a moment is no reason to change a setting.
 */
export const isRefusal = (status: number) =>
  status >= 300 && status < 500 && status !== 408 && status !== 429;

/** A short name for what went wrong. Its message could quote an address or a key. */
export const reasonOf = (error: unknown): string => {
  const { code, name } = error as { code?: unknown; name?: string };
  return typeof code === "string" ? code : (name ?? "unknown");
};

/**
 * Asks a service at the start whether it takes our key, and writes one line. `ask`
 * gives "ok" or "refused: <why>", and throws when it gets no answer. It never stops
 * the server, because a restart does not repair a key or an outage.
 */
export async function check(
  service: string,
  ask: () => Promise<string>,
  minutes = 1,
): Promise<void> {
  const what = `${service}-check`;
  try {
    // Everything starts at once in a deployment, so the first try can be too early.
    const answer = await retry(ask, minutes, 5_000);
    const level = answer.startsWith("refused") ? "error" : "info";
    log({ level, what, message: `${service} ${answer}` });
  } catch (error) {
    log({ level: "warn", what, message: `${service} not reached: ${reasonOf(error)}` });
  }
}
