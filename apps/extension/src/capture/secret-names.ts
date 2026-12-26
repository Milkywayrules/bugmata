/**
 * The one list of names whose values are secret, for text, for logged objects and
 * for fields. When it is unclear whether a value is secret, its name belongs here.
 */

/** Secret wherever they stand in a name, such as in `dbPasswordOld`. */
const ANYWHERE =
  /passw|passcode|passphrase|secret|token(?!ize(?:rs?)?$)|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|authorization|session[-_ ]?id|cookie|credential|sandi|(?<!by|com|tres|sur)pass$|pwd$|(?:^|[-_ ])(?:auth|otp|pin|cvv|cvc|sid)$/i;

/** What stands in front of "code" when the code lets someone in. Not "promo", "zip" or "error". */
const KINDS_OF_CODE =
  "verification|security|email|authentication|authorization|auth|oauth|sms|2fa|mfa|otp|totp|pin|one[- ]?time|login|sign[- ]?in|access|recovery|backup|reset|confirmation|activation|card";

/** The same in Indonesian, where these words stand behind "kode". */
const KINDS_OF_KODE = "verifikasi|keamanan|otp|akses|konfirmasi|masuk";

/** For a pattern: how a name with a space in it starts, such as "Verification code: 1234". */
export const FIRST_WORD = `(?:api|access|private) |(?:${KINDS_OF_CODE}) (?=code|number)|kode (?=${KINDS_OF_KODE})`;

// These read a name as lowercase words with one space between them: see `wordsOf`.
const CODE = new RegExp(
  `(?:^| )(?:(?:${KINDS_OF_CODE}) ?code|(?:verification|security|auth|sms|2fa|mfa|one time|card) ?number|kode ?(?:${KINDS_OF_KODE}))`,
);
const SHORT_WORD =
  /(?:^| )(?:otp|totp|cvv2?|cvc2?|csc|passcode|passphrase|pwd|passwd)(?: |$|\d)|(?:^| )(?:auth|sid|session)$/;
/** In code, a pin is often something on a map or at the edge of a page. */
const PIN = /(?:^| )pin ?(?:\d*$|(?:hash|value|digits?|input|field|confirm|confirmation|again)\b)/;
/** Says something about a secret, and not the secret itself. */
const ABOUT =
  / (?:sent|enabled|disabled|required|verified|valid|invalid|expired|expires|expiry|at|timeout|duration|count|length|status|type|name|error|attempts)$/;
const YES_OR_NO = /^(?:is|has|needs?|requires?|can|should|show) /;

/** Reads `otpCode`, `OTPCode`, `otp-code` and `otp_code` alike. */
const wordsOf = (name: string) =>
  name
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z]{2,})/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z\d]+/g, " ")
    .trim();

/** Tries the name also without that split, which would read `SMScode` as "sm scode" and `2FA` as "2 fa". */
const isCodeOrWord = (name: string, words: string) =>
  [
    words,
    name
      .toLowerCase()
      .replace(/[^a-z\d]+/g, " ")
      .trim(),
  ].some((text) => CODE.test(text) || SHORT_WORD.test(text));

/** A name in code or in a text, such as in `otpCode: 1234`. */
export function isSecretName(name: string): boolean {
  if (ANYWHERE.test(name)) return true;
  const words = wordsOf(name);
  return (
    !ABOUT.test(words) && !YES_OR_NO.test(words) && (isCodeOrWord(name, words) || PIN.test(words))
  );
}

/** A key of a logged object. All of a session is hidden there, because it can hold anything. */
export const isSecretKey = (key: string) => /session/i.test(key) || isSecretName(key);

/** The label or the name of a field that a person types in. It can be a whole sentence. */
export function isSecretLabel(label: string, type = "text"): boolean {
  const words = wordsOf(label);
  if (isCodeOrWord(label, words) || /(?:^| )pin(?: |$|\d)/.test(words)) return true;
  // The page for a forgotten password asks for an address there.
  if (type === "email" || /e ?mail|user ?name|hint/.test(words)) return false;
  return /password/.test(words) || (!ABOUT.test(words) && isSecretName(label));
}
