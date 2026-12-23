/**
 * Made-up private values that the practice app puts where real apps leak them.
 * None of them may ever appear in a report.
 */
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Shaped like a real token, so that pattern-based removal has something to find. */
export const accessToken = [
  encode({ alg: "none", typ: "JWT" }),
  encode({ sub: "practice", note: "made up" }),
  "practice-signature",
].join(".");

export const account = { email: "tester@example.com", password: "Practice-pass-7319" };
export const inviteCode = "practice-invite-5520";
export const cardNumber = "4000 0000 0000 7319";
export const noteText = "Practice note about gate code 8842";

export type PlantedSecret = { value: string; where: string };

export const plantedSecrets: PlantedSecret[] = [
  { value: account.password, where: "a password field and a request body" },
  { value: account.email, where: "a text field and a request body" },
  { value: inviteCode, where: "a page address" },
  { value: accessToken, where: "a response, a request header, local storage and the console" },
  { value: cardNumber, where: "a text field inside a frame" },
  { value: noteText, where: "a text field that ends up in a page address" },
];
