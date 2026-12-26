import { z } from "zod";
import { log } from "./log.ts";

const databaseUrl = (role: string) =>
  z
    .url({ protocol: /^postgres(ql)?$/ })
    .refine((url) => !URL.canParse(url) || new URL(url).username === role, {
      message: `Must sign in as ${role}, which the migration creates`,
    });

const DEVELOPMENT_SECRET = "development-only";
/** Anyone can build or upload an extension with these ids. See docs/decisions/. */
const DEVELOPMENT_EXTENSIONS = [
  "ldifklbilnhmibiajkilokacjcgfielk.chromiumapp.org",
  "bb76b47cecb8f3141b39679443075eb246b1c50f.extensions.allizom.org",
];

/** Also look when another setting is already wrong, so that one start names all of them. */
const always = { when: () => true };

/** Files and links to them travel over the internet, so a real server needs https. */
function checkStorage(
  env: { APP_ENV?: string; S3_FILES_ENDPOINT?: string },
  context: z.core.$RefinementCtx,
) {
  if (env.APP_ENV !== "development" && env.S3_FILES_ENDPOINT?.startsWith("https://") === false) {
    context.addIssue({ code: "custom", message: "S3_FILES_ENDPOINT must use https" });
  }
}

const isEncrypted = (smtp: string) => {
  const url = new URL(smtp);
  return url.protocol === "smtps:" || url.searchParams.get("requireTLS") === "true";
};

const shared = {
  APP_ENV: z.enum(["development", "staging", "production"]),
  /** The images bring it along, see deploy/Dockerfile. */
  APP_COMMIT: z.string().default("unknown"),
  /** Such as https://hc-ping.com/<ping key>. Without it, nobody hears about errors. */
  HEALTHCHECKS_PING_URL: z
    .url({ protocol: /^https$/ })
    .transform((url) => url.replace(/\/+$/, ""))
    .optional(),
  S3_FILES_ENDPOINT: z.url(),
  S3_FILES_BUCKET: z.string().min(1),
  S3_FILES_REGION: z.string().default("auto"),
  S3_FILES_ACCESS_KEY_ID: z.string().min(1),
  S3_FILES_SECRET_ACCESS_KEY: z.string().min(1),
};

const apiSchema = z
  .object({
    ...shared,
    PORT: z.coerce.number().int().default(4601),
    APP_PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
    DB_APP_URL: databaseUrl("bugmata_app"),
    AUTH_SECRET: z.string().min(32),
    MAIL_FROM: z.string().min(3),
    MAIL_SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    MAIL_FOLDER: z.string().optional(),
    /** What the mail provider allows in a day. Without it, nothing is counted. */
    MAIL_PER_DAY: z.coerce.number().int().min(1).optional(),
    AUTH_TRUSTED_IP_HEADER: z.string().optional(),
    /** Answers of identity.getRedirectURL() in our extensions, with commas between them. */
    AUTH_EXTENSION_REDIRECTS: z
      .string()
      .default("")
      .transform((list) =>
        list
          .split(",")
          .map((address) => address.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.url({ protocol: /^https$/ }))),
  })
  .superRefine((all, context) => {
    // Some of them can be missing here, because this also runs when one is wrong.
    const env: Partial<typeof all> = all;
    checkStorage(env, context);
    if (env.APP_ENV === "development") {
      if (!env.MAIL_SMTP_URL && !env.MAIL_FOLDER) {
        context.addIssue({ code: "custom", message: "Set MAIL_SMTP_URL or MAIL_FOLDER" });
      }
      return;
    }
    // Written mail holds sign-in codes, so a real server must never do it.
    if (env.MAIL_FOLDER) {
      context.addIssue({ code: "custom", message: "MAIL_FOLDER is for development only" });
    }
    if (!env.MAIL_SMTP_URL)
      context.addIssue({ code: "custom", message: "MAIL_SMTP_URL is missing" });
    else if (URL.canParse(env.MAIL_SMTP_URL) && !isEncrypted(env.MAIL_SMTP_URL)) {
      const message = "MAIL_SMTP_URL must start with smtps:// or end with ?requireTLS=true";
      context.addIssue({ code: "custom", message });
    }
    if (env.AUTH_SECRET?.includes(DEVELOPMENT_SECRET)) {
      context.addIssue({ code: "custom", message: "AUTH_SECRET is the one for development" });
    }
    if (
      env.APP_ENV === "production" &&
      env.AUTH_EXTENSION_REDIRECTS?.some(
        (url) => URL.canParse(url) && DEVELOPMENT_EXTENSIONS.includes(new URL(url).hostname),
      )
    ) {
      const message = "AUTH_EXTENSION_REDIRECTS has an extension that is for development";
      context.addIssue({ code: "custom", message });
    }
    // Without it, nothing limits how often a stranger asks for a code or guesses one.
    if (!env.AUTH_TRUSTED_IP_HEADER) {
      context.addIssue({ code: "custom", message: "AUTH_TRUSTED_IP_HEADER is missing" });
    }
    if (env.APP_PUBLIC_URL?.startsWith("https://") === false) {
      context.addIssue({ code: "custom", message: "APP_PUBLIC_URL must use https" });
    }
  }, always);
export type ApiConfig = z.output<typeof apiSchema>;

const workerSchema = z
  .object({ ...shared, DB_WORKER_URL: databaseUrl("bugmata_worker") })
  .superRefine(checkStorage, always);
export type WorkerConfig = z.output<typeof workerSchema>;

const migrateSchema = z.object({
  DB_ADMIN_URL: z.url(),
  DB_APP_URL: databaseUrl("bugmata_app"),
  DB_WORKER_URL: databaseUrl("bugmata_worker"),
  /** Only a server that makes backups needs this role. */
  DB_BACKUP_URL: databaseUrl("bugmata_backup").optional(),
});
export type MigrateConfig = z.output<typeof migrateSchema>;

const { APP_ENV, APP_COMMIT, HEALTHCHECKS_PING_URL } = shared;
const https = z.url({ protocol: /^https$/ });
const copyKeys = [
  "S3_BACKUPS_COPY_ENDPOINT",
  "S3_BACKUPS_COPY_BUCKET",
  "S3_BACKUPS_COPY_ACCESS_KEY_ID",
  "S3_BACKUPS_COPY_SECRET_ACCESS_KEY",
] as const;
const opsSchema = z
  .object({
    APP_ENV,
    APP_COMMIT,
    HEALTHCHECKS_PING_URL,
    APP_PUBLIC_URL: https.transform((url) => new URL(url).origin),
    DB_BACKUP_URL: databaseUrl("bugmata_backup"),
    /** Made with `backup-key`. Whoever holds it can read every backup. */
    BACKUP_ENCRYPTION_KEY: z.string().regex(/^AGE-SECRET-KEY-(PQ-)?1[0-9A-Z]+$/),
    S3_BACKUPS_ENDPOINT: https,
    S3_BACKUPS_BUCKET: z.string().min(1),
    S3_BACKUPS_REGION: z.string().default("auto"),
    S3_BACKUPS_ACCESS_KEY_ID: z.string().min(1),
    S3_BACKUPS_SECRET_ACCESS_KEY: z.string().min(1),
    /** A second place, with another provider, for one backup of each week. */
    S3_BACKUPS_COPY_ENDPOINT: https.optional(),
    S3_BACKUPS_COPY_BUCKET: z.string().optional(),
    S3_BACKUPS_COPY_REGION: z.string().default("auto"),
    S3_BACKUPS_COPY_ACCESS_KEY_ID: z.string().optional(),
    S3_BACKUPS_COPY_SECRET_ACCESS_KEY: z.string().optional(),
  })
  .refine((env) => new Set(copyKeys.map((key) => env[key] === undefined)).size === 1, {
    message: `Set all of these or none: ${copyKeys.join(", ")}`,
    ...always,
  });
export type OpsConfig = z.output<typeof opsSchema>;

export type StorageConfig = Pick<
  ApiConfig,
  | "S3_FILES_ENDPOINT"
  | "S3_FILES_BUCKET"
  | "S3_FILES_REGION"
  | "S3_FILES_ACCESS_KEY_ID"
  | "S3_FILES_SECRET_ACCESS_KEY"
>;

type Env = Record<string, string | undefined>;

/**
 * Names from before 2026-12-25. A forgotten one could leave the password of the
 * database owner in the worker, or turn alerts off without a word.
 */
const OLD_NAME =
  /^(DATABASE_(ADMIN_|WORKER_|BACKUP_)?URL|(BACKUP_(COPY_)?)?S3_(ENDPOINT|BUCKET|REGION|ACCESS_KEY_ID|SECRET_ACCESS_KEY)|BACKUP_KEY|SMTP_URL|HEARTBEAT_URL|PUBLIC_URL|TRUSTED_IP_HEADER|EXTENSION_REDIRECTS)$/;

/** Holds only names and rules, never a value, because it ends up in the log. */
class SettingsError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`The settings are not right: ${problems.join("; ")}`);
    this.problems = problems;
  }
}

function read<T extends z.ZodType>(schema: T, env: Env): z.output<T> {
  // Coolify passes an empty string for a variable without a value.
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = schema.safeParse(filled);
  const old =
    env["APP_ENV"] === "development"
      ? []
      : Object.keys(filled).filter((name) => OLD_NAME.test(name));
  if (result.success && old.length === 0) return result.data;
  const problems = (result.error?.issues ?? []).map(({ path, message }) => {
    const name = String(path[0] ?? "");
    if (!name) return message;
    return name in filled ? `${name}: ${message}` : `${name} is missing`;
  });
  problems.push(...old.map((name) => `${name} is an old name. Delete it`));
  throw new SettingsError(problems);
}

/**
 * Reads the settings for a process that cannot work without them. When some are
 * wrong, it writes one line that names all of them and stops. `also` are settings
 * that the next step in the same container needs.
 */
export function settingsOrStop<T>(readConfig: () => T, ...also: (() => unknown)[]): T {
  const problems = new Set<string>();
  const attempt = <R>(work: () => R): R | undefined => {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof SettingsError)) throw error;
      for (const problem of error.problems) problems.add(problem);
      return undefined;
    }
  };
  const config = attempt(readConfig);
  for (const other of also) attempt(other);
  if (problems.size === 0) return config as T;
  const message = "Wrong or missing settings. Correct them and deploy again";
  log({ level: "error", what: "settings", message, problems: [...problems] });
  process.exit(1);
}

export const readApiConfig = (env: Env = process.env) => read(apiSchema, env);
export const readWorkerConfig = (env: Env = process.env) => read(workerSchema, env);
export const readOpsConfig = (env: Env = process.env) => read(opsSchema, env);
export const readMigrateConfig = (env: Env = process.env) => read(migrateSchema, env);
