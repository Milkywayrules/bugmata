type Prefix = "per" | "wsp" | "prj" | "rep" | "cap" | "ast" | "att" | "evt" | "tok" | "inv" | "row";

/** Ids sort by creation time (UUIDv7) and say what they belong to. */
export function newId(prefix: Prefix, now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 2 ** (8 * (5 - i))) % 256;
  bytes[6] = 0x70 | (bytes[6]! & 0x0f);
  bytes[8] = 0x80 | (bytes[8]! & 0x3f);
  return `${prefix}_${Buffer.from(bytes).toString("hex")}`;
}
