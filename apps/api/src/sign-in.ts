import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { MAX_EMAIL, SIGN_IN_CODE_MINUTES } from "@bugmata/contract";
import { APIError, createAuthEndpoint, formCsrfMiddleware, getIP } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import type { BetterAuthPlugin } from "better-auth";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { ApiConfig } from "./config.ts";
import type { Database } from "./db/client.ts";
import { verifications } from "./db/schema.ts";
import { newId } from "./id.ts";
import { take, takeMail } from "./limits.ts";
import { log } from "./log.ts";
import { isRefusedAddress, type SendMail } from "./mail.ts";

export const SEND_CODE = "/email-otp/send-verification-otp";
export const TRY_CODE = "/sign-in/email-otp";

const KNOWN_FOR = 180 * 24 * 60 * 60;
const address = z.string().toLowerCase().max(MAX_EMAIL).pipe(z.email());

const wrongCode = () =>
  new APIError("BAD_REQUEST", { message: "This code is wrong or too old. Ask for a new one." });

const isSame = (one: string, other: string) => {
  const [a, b] = [Buffer.from(one), Buffer.from(other)];
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Sign-in with a code by email. A code works only in the browser that asked for
 * it. So a stranger who knows an address can neither replace the code of its
 * person nor use up its tries.
 *
 * Strangers can still use up the limits of an address. So the browsers that have
 * signed in to it before share limits that only someone on the same network can use up.
 */
export function signInWithCode(config: ApiConfig, db: Database, sendMail: SendMail) {
  const sign = (...parts: string[]) =>
    createHmac("sha256", config.AUTH_SECRET).update(JSON.stringify(parts)).digest("base64url");

  function callerOf(headers: Headers | undefined, options: Parameters<typeof getIP>[1]) {
    const header = config.AUTH_TRUSTED_IP_HEADER;
    if (!header) return undefined;
    // Better Auth can take an unknown caller for this machine, so look first.
    const caller = headers && isIP(headers.get(header)?.trim() ?? "") && getIP(headers, options);
    if (caller) return caller;
    log({ level: "error", what: "trusted-ip-header-unusable" });
    throw new APIError("BAD_REQUEST", { message: "This server is not set up correctly." });
  }

  const knownCookie = (email: string) => `known_${sign("known name", email).slice(0, 12)}`;
  /** Only someone who has read the mail of this address gets this note. */
  const knownNote = (email: string, until: number) =>
    `${until}.${sign("known browser", email, String(until))}`;
  const isKnown = (email: string, note: string) => {
    const until = Number(note.split(".")[0]);
    return until > Date.now() && isSame(note, knownNote(email, until));
  };

  const mayAsk = async (email: string, caller: string | undefined, known: boolean) => {
    // Counted by address and by network, because one person can collect many notes.
    const own =
      known &&
      (await take(db, "codesToAddressWhenKnown", email)) &&
      (await take(db, "codesToAddressWhenKnownInADay", email)) &&
      // Last, so that a refused request takes nothing from the rest of an office.
      (!caller || (await take(db, "codesByCallerWhenKnown", caller)));
    return (
      own ||
      ((!caller ||
        ((await take(db, "codesToAddressByCaller", `${email} ${caller}`)) &&
          (await take(db, "codesToAddressByCallerInADay", `${email} ${caller}`)) &&
          (await take(db, "codesByCaller", caller)))) &&
        (await take(db, "codesToAddressInAnHour", email)) &&
        (await take(db, "codesToAddressInADay", email)))
    );
  };

  async function mailCode(email: string, code: string) {
    await takeMail(db, config.MAIL_PER_DAY, "code");
    try {
      await sendMail({
        to: email,
        subject: `${code} is your bugmata code`,
        text: `Your sign-in code is ${code}. It works for ${SIGN_IN_CODE_MINUTES} minutes, in the browser where you asked for it.\n\nIf you didn't ask for it, you can ignore this email.\n`,
      });
    } catch (error) {
      const { message } = error as Error;
      // Anyone can type an address that does not exist, and that is no reason to call us.
      const level = isRefusedAddress(message) ? "warn" : "error";
      log({ level, what: "code-mail", message });
      throw new APIError("SERVICE_UNAVAILABLE", { message: "The email could not be sent." });
    }
  }

  const send = createAuthEndpoint(
    SEND_CODE,
    {
      method: "POST",
      use: [formCsrfMiddleware],
      body: z.object({ type: z.literal("sign-in"), email: address }),
    },
    async (ctx) => {
      const { email } = ctx.body;
      const caller = callerOf(ctx.headers, ctx.context.options);
      const { createAuthCookie } = ctx.context;

      const note = ctx.getCookie(createAuthCookie(knownCookie(email)).name) ?? "";
      if (!(await mayAsk(email, caller, isKnown(email, note)))) {
        throw new APIError("TOO_MANY_REQUESTS", {
          message: "Too many codes. Use the newest one, or try again later.",
        });
      }

      const code = String(randomInt(1_000_000)).padStart(6, "0");
      // First the mail: when it fails, an earlier code still works.
      await mailCode(email, code);

      const cookie = createAuthCookie("code_browser", { maxAge: SIGN_IN_CODE_MINUTES * 60 });
      const secret = randomBytes(32).toString("base64url");
      const identifier = sign("sign-in", secret, email);
      await db.insert(verifications).values({
        id: newId("row"),
        identifier,
        value: sign("code", identifier, code),
        expiresAt: new Date(Date.now() + SIGN_IN_CODE_MINUTES * 60_000),
      });
      ctx.setCookie(cookie.name, secret, cookie.attributes);
      return ctx.json({ success: true });
    },
  );

  const enter = createAuthEndpoint(
    TRY_CODE,
    {
      method: "POST",
      use: [formCsrfMiddleware],
      body: z.object({ email: address, otp: z.string().max(20) }),
    },
    async (ctx) => {
      const { email, otp } = ctx.body;
      const { createAuthCookie, internalAdapter } = ctx.context;
      const secret = ctx.getCookie(createAuthCookie("code_browser").name);
      if (!secret) throw wrongCode();
      const identifier = sign("sign-in", secret, email);
      const [waiting] = await db
        .select()
        .from(verifications)
        .where(
          and(eq(verifications.identifier, identifier), gt(verifications.expiresAt, new Date())),
        );
      if (!waiting) throw wrongCode();
      // Counted before the comparison, so that many tries at once are no way around it.
      if (!(await take(db, "triesForACode", waiting.id))) throw wrongCode();
      if (!isSame(waiting.value, sign("code", identifier, otp))) throw wrongCode();
      // Of many right answers at once, only the one that removes the code gets in.
      const used = await db
        .delete(verifications)
        .where(eq(verifications.id, waiting.id))
        .returning({ id: verifications.id });
      if (used.length === 0) throw wrongCode();

      const find = async () => (await internalAdapter.findUserByEmail(email))?.user;
      const user =
        (await find()) ??
        (await internalAdapter
          .createUser({ email, emailVerified: true, name: "" }, { method: "email-otp" })
          .catch(async (error: unknown) => {
            // The same person may have come in with another browser at this moment.
            const other = await find();
            if (other) return other;
            throw error;
          }));
      // This is the only way in, so nobody can have an address that is not verified.
      if (!user.emailVerified) throw wrongCode();
      const session = await internalAdapter.createSession(user.id);
      await setSessionCookie(ctx, { session, user });

      const cookie = createAuthCookie(knownCookie(email), { maxAge: KNOWN_FOR });
      const until = Date.now() + KNOWN_FOR * 1000;
      ctx.setCookie(cookie.name, knownNote(email, until), cookie.attributes);
      return ctx.json({ success: true });
    },
  );

  return {
    id: "sign-in-with-code",
    endpoints: { sendSignInCode: send, enterSignInCode: enter },
  } satisfies BetterAuthPlugin;
}
