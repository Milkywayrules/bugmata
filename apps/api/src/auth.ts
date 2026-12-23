import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins/email-otp";
import { sql } from "drizzle-orm";
import type { ApiConfig } from "./config.ts";
import type { Database } from "./db/client.ts";
import * as schema from "./db/schema.ts";
import { newId } from "./id.ts";
import type { SendMail } from "./mail.ts";

export const AUTH_PATH = "/api/auth";
const CODE_MINUTES = 10;

// Better Auth has many more doors, and some had serious flaws. Only these open.
const OPEN_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/get-session",
  "/sign-out",
  "/update-user",
]);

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
        "/email-otp/send-verification-otp": { window: 60, max: 3 },
        "/sign-in/email-otp": { window: 60, max: 10 },
      },
    },
    advanced: {
      cookiePrefix: "usetarsee",
      useSecureCookies: config.PUBLIC_URL.startsWith("https://"),
      // Without a proxy that we trust, a caller could invent this address.
      ipAddress: config.TRUSTED_IP_HEADER
        ? { ipAddressHeaders: [config.TRUSTED_IP_HEADER] }
        : { disableIpTracking: true },
      database: { generateId: ({ model }) => newId(model === "user" ? "per" : "row") },
    },
    databaseHooks: {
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
          await sendMail({
            to: email,
            subject: `${otp} is your usetarsee code`,
            text: `Your sign-in code is ${otp}. It works for ${CODE_MINUTES} minutes.\n\nIf you did not ask for it, you can ignore this email.\n`,
          });
        },
      }),
    ],
    telemetry: { enabled: false },
  });

  return {
    isOpen: (path: string) => OPEN_PATHS.has(path.slice(AUTH_PATH.length)),
    handle: (request: Request) => auth.handler(request),
    async personOf(headers: Headers) {
      const session = await auth.api.getSession({ headers });
      if (!session) return undefined;
      const { id, name, email } = session.user;
      return { id, name, email };
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
