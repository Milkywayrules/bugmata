import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nameSchema } from "@bugmata/contract";
import { sql } from "drizzle-orm";
import type { ApiConfig } from "./config.ts";
import type { Database } from "./db/client.ts";
import * as schema from "./db/schema.ts";
import { newId } from "./id.ts";
import { log } from "./log.ts";
import type { SendMail } from "./mail.ts";
import { SEND_CODE, signInWithCode, TRY_CODE } from "./sign-in.ts";

export const AUTH_PATH = "/api/auth";
const SIGN_OUT = "/sign-out";
// Better Auth has many more doors, and some had serious flaws. Only these open.
const OPEN_PATHS = new Set([SEND_CODE, TRY_CODE, "/get-session", SIGN_OUT, "/update-user"]);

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
    appName: "bugmata",
    baseURL: config.APP_PUBLIC_URL,
    basePath: AUTH_PATH,
    secret: config.AUTH_SECRET,
    trustedOrigins: [config.APP_PUBLIC_URL],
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
        // Only against a flood. An office shares one address, and limits.ts does the rest.
        [SEND_CODE]: { window: 60, max: 30 },
        [TRY_CODE]: { window: 60, max: 60 },
      },
    },
    advanced: {
      cookiePrefix: "bugmata",
      useSecureCookies: config.APP_PUBLIC_URL.startsWith("https://"),
      // Better Auth would skip this check in tests, and then they prove nothing.
      disableOriginCheck: false,
      // Without a proxy that we trust, a caller could invent this address.
      ipAddress: config.AUTH_TRUSTED_IP_HEADER
        ? // One customer of a hosting company often holds a whole /48.
          { ipAddressHeaders: [config.AUTH_TRUSTED_IP_HEADER], ipv6Subnet: 48 }
        : { disableIpTracking: true },
      database: { generateId: ({ model }) => newId(model === "user" ? "per" : "row") },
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
    hooks: {
      // Its own sign-out says that all is well even when the session could not be
      // deleted. So we delete it first, and an error here stops the sign-out.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== SIGN_OUT) return;
        const { authCookies, internalAdapter, secret } = ctx.context;
        const token = await ctx.getSignedCookie(authCookies.sessionToken.name, secret);
        if (token) await internalAdapter.deleteSession(token);
      }),
    },
    plugins: [signInWithCode(config, db, sendMail)],
    telemetry: { enabled: false },
    // Otherwise its router writes the whole error, see `handle` below.
    onAPIError: { throw: true },
    logger: {
      // Its own messages hold whole queries, with addresses and session tokens.
      log: (level, message, ...details) => {
        if (level === "debug") return;
        const failed = details.map(reasonOf).find(Boolean);
        // Many of these mean that APP_PUBLIC_URL is not the real address.
        const why = failed ?? (message.startsWith("Invalid origin") ? "origin" : undefined);
        // Without an error behind it, someone only sent a wrong request. No reason to call us.
        const calm = level === "error" && !failed ? "warn" : level;
        log({ level: calm, what: "sign-in", ...(why && { why }) });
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
