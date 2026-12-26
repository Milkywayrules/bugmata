import { expect, test } from "bun:test";
import { isSecretKey, isSecretLabel, isSecretName } from "./secret-names.ts";

const CODES = [
  "otpCode",
  "otp_code",
  "otp-code",
  "OTPCode",
  "otpcode",
  "userOtp",
  "otp1",
  "totpCode",
  "verificationCode",
  "sms_verification_code",
  "securityCode",
  "oneTimeCode",
  "one-time-code",
  "2faCode",
  "2FA_CODE",
  "SMScode",
  "OTPcode",
  "emailCode",
  "kodeVerifikasi",
  "kode_otp",
  "mfa_code",
  "loginCode",
  "recoveryCodes",
  "cvv2",
  "cvc2",
  "cardCvv",
  "card_number",
  "pinCode",
  "newPin",
  "pin_confirmation",
];
const OTHERS = [
  "password",
  "newPassword",
  "dbpass",
  "userPwd",
  "accessToken",
  "api-key",
  "client_secret",
  "privateKey",
  "sessionId",
  "session",
  "sid",
  "userSid",
  "basicAuth",
  "tokenizeKey",
  "kata-sandi",
];

test.each([...CODES, ...OTHERS])("%s names a secret everywhere", (name) => {
  expect(isSecretName(name)).toBe(true);
  expect(isSecretKey(name)).toBe(true);
  expect(isSecretLabel(name)).toBe(true);
});

test.each([
  "author",
  "authority",
  "authenticated",
  "isAuth",
  "tokenize",
  "tokenizer",
  "pinned",
  "pinSpacing",
  "pin-type",
  "spinner",
  "shipping",
  "shippingCode",
  "keyboard",
  "statusCode",
  "errorCode",
  "error_code",
  "countryCode",
  "zipCode",
  "postalCode",
  "promoCode",
  "couponCode",
  "currencyCode",
  "code",
  "orderNumber",
  "phoneNumber",
  "bypass",
  "compass",
  "insider",
  "otpSent",
  "otpLength",
  "hasOtp",
  "verificationCodeStatus",
  "discardNumber",
])("%s names no secret", (name) => {
  expect(isSecretName(name)).toBe(false);
  expect(isSecretKey(name)).toBe(false);
});

test("an object keeps nothing under a key about a session", () => {
  expect(isSecretKey("sessionData")).toBe(true);
  // In a text, this is often the bug.
  expect(isSecretName("sessionTimeout")).toBe(false);
});

test("a field for an address is no password field", () => {
  for (const label of ["Password reset email", "Forgot password: user name", "Password hint"]) {
    expect(isSecretLabel(label)).toBe(false);
  }
  expect(isSecretLabel("Forgot your password?", "email")).toBe(false);
  expect(isSecretLabel("Forgot your password?")).toBe(true);
  expect(isSecretLabel("Email me at this address for the token", "email")).toBe(false);
});

test("the label of a field is a whole text", () => {
  for (const label of ["Enter the PIN from your card", "Your OTP, please", "Password type"]) {
    expect(isSecretLabel(label)).toBe(true);
  }
  for (const label of ["Token name", "Shipping address", "Promo code", "Zip code", "Author"]) {
    expect(isSecretLabel(label)).toBe(false);
  }
});
