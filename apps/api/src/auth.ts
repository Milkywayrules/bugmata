import { isIP } from "node:net";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { nameSchema } from "@usetarsee/contract";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { ApiConfig } from "./config.ts";
import type { Database } from "./db/client.ts";
import * as schema from "./db/schema.ts";
import { newId } from "./id.ts";
import { take, takeMail } from "./limits.ts";
import type { SendMail } from "./mail.ts";

export const AUTH_PATH = "/api/auth";
const CODE_MINUTES = 10;

const SEND_CODE = "/email-otp/send-verification-otp";
const TRY_CODE = "/sign-in/email-otp";

// Better Auth has many more doors, and some had serious flaws. Only these open.
const OPEN_PATHS = new Set([SEND_CODE, TRY_CODE, "/get-session", "/sign-out", "/update-user"]);

const address = z.string().toLowerCase().max(254).pipe(z.email());
const codeRequest = z.object({ type: z.literal("sign-in"), email: address });
const tryRequest = z.object({ email: address });

/** What went wrong, without any value from the request. */
function reasonOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const { cause = error } = error;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" && /^\w{1,40}$/.test(code) ? code : error.name;
}

/** Strangers see this name in an invitation, and an AI reads it in a report. */
function cleanProfile(change: { name?: string | null; image?: string | null }, isNew = false) {
  const clean: { name?: string; image: null } = { image: null };
  // A new account has no name until its person types one.
  if (change.name !== undefined && !(isNew && !change.name)) {
    const name = nameSchema.safeParse(change.name);
    if (!name.success) throw new APIError("BAD_REQUEST", { message: "This name does not work." });
    clean.name = name.data;
  }
  return clean;
}

/**
 * Sign-in with a code by email, and nothing else. Better Auth stays behind this
 * file: the rest of the API only asks who a request belongs to.
 */
export function createAuth(config: ApiConfig, db: Database, sendMail: SendMail) {
  const auth = betterAuth({
    appName: "usetarsee",
    baseURL: config.PUBLIC_URL,
    basePath: AUTH_PATH,
    secret: config.AUTH_SECRET,
    trustedOrigins: [config.PUBLIC_URL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
        rateLimit: schema.rateLimits,
      },
    }),
    session: { expiresIn: 30 * 24 * 60 * 60, updateAge: 24 * 60 * 60 },
    user: { changeEmail: { enabled: false }, deleteUser: { enabled: false } },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        [SEND_CODE]: { window: 60, max: 3 },
        [TRY_CODE]: { window: 60, max: 10 },
      },
    },
    advanced: {
      cookiePrefix: "usetarsee",
      useSecureCookies: config.PUBLIC_URL.startsWith("https://"),
      // Without a proxy that we trust, a caller could invent this address.
      ipAddress: config.TRUSTED_IP_HEADER
        ? // One customer of a hosting company often holds a whole /48.
          { ipAddressHeaders: [config.TRUSTED_IP_HEADER], ipv6Subnet: 48 }
        : { disableIpTracking: true },
      database: { generateId: ({ model }) => newId(model === "user" ? "per" : "row") },
    },
    hooks: {
      // Before the old code is replaced, so that it still works when a new one is refused.
      before: createAuthMiddleware(async (context) => {
        const isTry = context.path === TRY_CODE;
        if (!isTry && context.path !== SEND_CODE) return;
        const asked = (isTry ? tryRequest : codeRequest).safeParse(context.body);
        // Other types send no mail, so they must not use up anything either.
        if (!asked.success) {
          throw new APIError("BAD_REQUEST", { message: "This is not an email address." });
        }
        const { email } = asked.data;
        const header = config.TRUSTED_IP_HEADER;
        // Better Auth can take an unknown caller for this machine, so look first.
        const caller =
          header && isIP(context.headers?.get(header)?.trim() ?? "")
            ? getIP(context.headers!, context.context.options)
            : null;
        if (header && !caller) {
          console.error(JSON.stringify({ level: "error", what: "trusted-ip-header-unusable" }));
          throw new APIError("BAD_REQUEST", { message: "This server is not set up correctly." });
        }
        if (isTry) {
          const mayTry =
            !caller ||
            ((await take(db, "triesByCaller", `${email} ${caller}`)) &&
              (await take(db, "triesByCallerInADay", `${email} ${caller}`)));
          if (mayTry) return;
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many tries. Wait a while before you try again.",
          });
        }
        const allowed =
          (!caller ||
            ((await take(db, "codesToAddressByCaller", `${email} ${caller}`)) &&
              (await take(db, "codesToAddressByCallerInADay", `${email} ${caller}`)) &&
              (await take(db, "codesByCaller", caller)))) &&
          (await take(db, "codesToAddressInAnHour", email)) &&
          (await take(db, "codesToAddressInADay", email));
        if (!allowed) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many codes. Use the newest one, or try again later.",
          });
        }
      }),
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, ...cleanProfile(user, true) } }) },
        update: { before: async (change) => ({ data: { ...change, ...cleanProfile(change) } }) },
      },
      session: {
        create: {
          before: async (session) => {
            await db.execute(
              sql`select app.ensure_workspace(${session.userId}, ${newId("wsp")}, ${newId("prj")})`,
            );
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 3,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") return;
          await takeMail(db, config.MAIL_PER_DAY, "code");
          const mail = {
            to: email,
            subject: `${otp} is your usetarsee code`,
            text: `Your sign-in code is ${otp}. It works for ${CODE_MINUTES} minutes.\n\nIf you did not ask for it, you can ignore this email.\n`,
          };
          try {
            await sendMail(mail);
          } catch (error) {
            // Better Auth hides this from everyone, so it has to show up here.
            const { message } = error as Error;
            console.error(JSON.stringify({ level: "error", what: "code-mail", message }));
            throw error;
          }
        },
      }),
    ],
    telemetry: { enabled: false },
    // Otherwise its router writes the whole error, see `handle` below.
    onAPIError: { throw: true },
    logger: {
      // Its own messages hold whole queries, with addresses and session tokens.
      log: (level, _message, ...details) => {
        const why = details.map(reasonOf).find(Boolean);
        console.error(JSON.stringify({ level, what: "sign-in", ...(why && { why }) }));
      },
    },
  });

  return {
    isOpen: (path: string) => OPEN_PATHS.has(path.slice(AUTH_PATH.length)),
    handle: (request: Request) =>
      auth.handler(request).catch((error: unknown) => {
        // oxlint-disable-next-line preserve-caught-error -- it holds email addresses
        throw new Error(`Sign-in failed: ${reasonOf(error) ?? "unknown"}`);
      }),
    async personOf(headers: Headers) {
      const session = await auth.api.getSession({ headers }).catch((error: unknown) => {
        // oxlint-disable-next-line preserve-caught-error -- it holds the session token
        throw new Error(`The session could not be read: ${reasonOf(error) ?? "unknown"}`);
      });
      if (!session) return undefined;
      const { id, name, email } = session.user;
      return { id, name, email };
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
