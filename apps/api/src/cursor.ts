import { Failure } from "./failure.ts";

/** Where to read on: the number of the last entry that was sent. */
export function readCursor(cursor: string | undefined): number | undefined {
  if (cursor === undefined) return undefined;
  if (!/^\d{1,9}$/.test(cursor)) throw new Failure("invalid_request", "The cursor is not valid.");
  return Number(cursor);
}
