import { sql } from "drizzle-orm";
import type { Database, Transaction } from "./db/client.ts";
import { Failure } from "./failure.ts";
import { log } from "./log.ts";

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

/** The one place for limits. Later, a plan can change them for its workspace. */
export const LIMITS = {
  // Per caller, so that a stranger cannot use up the codes of someone else. The
  // limit for the whole address only stops a flood from many places.
  codesToAddressByCaller: { most: 5, seconds: 15 * MINUTE },
  codesToAddressByCallerInADay: { most: 20, seconds: DAY },
  codesToAddressInAnHour: { most: 25, seconds: 60 * MINUTE },
  codesToAddressInADay: { most: 100, seconds: DAY },
  // Strangers can use up the limits above, so browsers that have signed in to the
  // address before share these first.
  codesToAddressWhenKnown: { most: 5, seconds: 15 * MINUTE },
  codesToAddressWhenKnownInADay: { most: 20, seconds: DAY },
  codesByCallerWhenKnown: { most: 100, seconds: DAY },
  // Longer than a code lives.
  triesForACode: { most: 3, seconds: 60 * MINUTE },
  // A whole office can share one address on the internet.
  codesByCaller: { most: 50, seconds: DAY },
  invitationsToAddress: { most: 3, seconds: DAY },
  invitationsByPerson: { most: 20, seconds: DAY },
  reportsByPerson: { most: 200, seconds: DAY },
  addedCapturesByPerson: { most: 400, seconds: DAY },
} as const;
type Limit = keyof typeof LIMITS;

const count = async (db: Database | Transaction, key: string, most: number, seconds: number) => {
  const { rows } = await db.execute<{ count: number | null }>(
    sql`select app.take(${key}, ${most}, ${seconds}) as count`,
  );
  return rows[0]?.count ?? undefined;
};

/** False when the limit is reached. In a transaction that fails, nothing is counted. */
export async function take(
  db: Database | Transaction,
  limit: Limit,
  who: string,
): Promise<boolean> {
  const { most, seconds } = LIMITS[limit];
  return (await count(db, `${limit}:${who}`, most, seconds)) !== undefined;
}

export async function takeOrFail(tx: Transaction, limit: Limit, who: string, message: string) {
  if (!(await take(tx, limit, who))) throw new Failure("too_many_requests", message);
}

// Sign-in codes share the provider's daily limit with all other mail. Other mail
// stops early, so that people can still sign in.
const SHARE_FOR_OTHER_MAIL = 0.7;
const NO_LIMIT = 2_000_000_000;

/** Counts one mail against the day. False when this kind of mail has to wait. */
export async function takeMail(
  db: Database,
  perDay: number | undefined,
  kind: "code" | "other",
): Promise<boolean> {
  if (perDay === undefined) return true;
  const others = Math.floor(perDay * SHARE_FOR_OTHER_MAIL);
  // A code is always tried: the provider may allow more than we think.
  const sent = await count(db, "mail", kind === "code" ? NO_LIMIT : others, DAY);
  if (sent === others) {
    // An error, because somebody has to act before the day ends.
    log({ level: "error", what: "mail-limit-near", sent, perDay });
  }
  return sent !== undefined;
}
