import { z } from "zod";

const databaseUrl = (role: string) =>
  z.url({ protocol: /^postgres(ql)?$/ }).refine((url) => new URL(url).username === role, {
    message: `Must sign in as ${role}, which the migration creates`,
  });

const DEVELOPMENT_SECRET = "development-only";
/** Anyone can build or upload an extension with these ids. See docs/decisions/. */
const DEVELOPMENT_EXTENSIONS = [
  "ldifklbilnhmibiajkilokacjcgfielk.chromiumapp.org",
  "62d81f7ff5dd1d6e9170fa133461573aec26ae9b.extensions.allizom.org",
];

/** Files and links to them travel over the internet, so a real server needs https. */
function checkStorage(
  env: { APP_ENV: string; S3_ENDPOINT: string },
  context: z.core.$RefinementCtx,
) {
  if (env.APP_ENV !== "development" && !env.S3_ENDPOINT.startsWith("https://")) {
    context.addIssue({ code: "custom", message: "S3_ENDPOINT must use https" });
  }
}

const isEncrypted = (smtp: string) => {
  const url = new URL(smtp);
  return url.protocol === "smtps:" || url.searchParams.get("requireTLS") === "true";
};

const shared = {
  APP_ENV: z.enum(["development", "staging", "production"]),
  /** Such as https://hc-ping.com/<ping key>. Without it, nobody hears about errors. */
  HEARTBEAT_URL: z
    .url({ protocol: /^https$/ })
    .transform((url) => url.replace(/\/+$/, ""))
    .optional(),
  S3_ENDPOINT: z.url(),
  S3_BUCKET: z.string().min(1),
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
};

const apiSchema = z
  .object({
    ...shared,
    PORT: z.coerce.number().int().default(4601),
    PUBLIC_URL: z.url().transform((url) => new URL(url).origin),
    DATABASE_URL: databaseUrl("usetarsee_app"),
    AUTH_SECRET: z.string().min(32),
    MAIL_FROM: z.string().min(3),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
    MAIL_FOLDER: z.string().optional(),
    /** What the mail provider allows in a day. Without it, nothing is counted. */
    MAIL_PER_DAY: z.coerce.number().int().min(1).optional(),
    TRUSTED_IP_HEADER: z.string().optional(),
    /** Answers of identity.getRedirectURL() in our extensions, with commas between them. */
    EXTENSION_REDIRECTS: z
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
  .superRefine((env, context) => {
    checkStorage(env, context);
    if (env.APP_ENV === "development") {
      if (!env.SMTP_URL && !env.MAIL_FOLDER) {
        context.addIssue({ code: "custom", message: "Set SMTP_URL or MAIL_FOLDER" });
      }
      return;
    }
    // Written mail holds sign-in codes, so a real server must never do it.
    if (env.MAIL_FOLDER) {
      context.addIssue({ code: "custom", message: "MAIL_FOLDER is for development only" });
    }
    if (!env.SMTP_URL) context.addIssue({ code: "custom", message: "SMTP_URL is missing" });
    else if (!isEncrypted(env.SMTP_URL)) {
      const message = "SMTP_URL must start with smtps:// or end with ?requireTLS=true";
      context.addIssue({ code: "custom", message });
    }
    if (env.AUTH_SECRET.includes(DEVELOPMENT_SECRET)) {
      context.addIssue({ code: "custom", message: "AUTH_SECRET is the one for development" });
    }
    if (
      env.APP_ENV === "production" &&
      env.EXTENSION_REDIRECTS.some((url) => DEVELOPMENT_EXTENSIONS.includes(new URL(url).hostname))
    ) {
      const message = "EXTENSION_REDIRECTS has an extension that is for development";
      context.addIssue({ code: "custom", message });
    }
    // Without it, nothing limits how often a stranger asks for a code or guesses one.
    if (!env.TRUSTED_IP_HEADER) {
      context.addIssue({ code: "custom", message: "TRUSTED_IP_HEADER is missing" });
    }
    if (!env.PUBLIC_URL.startsWith("https://")) {
      context.addIssue({ code: "custom", message: "PUBLIC_URL must use https" });
    }
  });
export type ApiConfig = z.output<typeof apiSchema>;

const workerSchema = z
  .object({ ...shared, DATABASE_WORKER_URL: databaseUrl("usetarsee_worker") })
  .superRefine(checkStorage);
export type WorkerConfig = z.output<typeof workerSchema>;

const migrateSchema = z.object({
  DATABASE_ADMIN_URL: z.url(),
  DATABASE_URL: databaseUrl("usetarsee_app"),
  DATABASE_WORKER_URL: databaseUrl("usetarsee_worker"),
  /** Only a server that makes backups needs this role. */
  DATABASE_BACKUP_URL: databaseUrl("usetarsee_backup").optional(),
});
export type MigrateConfig = z.output<typeof migrateSchema>;

const { APP_ENV, HEARTBEAT_URL } = shared;
const https = z.url({ protocol: /^https$/ });
const copyKeys = [
  "BACKUP_COPY_S3_ENDPOINT",
  "BACKUP_COPY_S3_BUCKET",
  "BACKUP_COPY_S3_ACCESS_KEY_ID",
  "BACKUP_COPY_S3_SECRET_ACCESS_KEY",
] as const;
const opsSchema = z
  .object({
    APP_ENV,
    HEARTBEAT_URL,
    PUBLIC_URL: https.transform((url) => new URL(url).origin),
    DATABASE_BACKUP_URL: databaseUrl("usetarsee_backup"),
    /** Made with `backup-key`. Whoever holds it can read every backup. */
    BACKUP_KEY: z.string().regex(/^AGE-SECRET-KEY-(PQ-)?1[0-9A-Z]+$/),
    BACKUP_S3_ENDPOINT: https,
    BACKUP_S3_BUCKET: z.string().min(1),
    BACKUP_S3_REGION: z.string().default("auto"),
    BACKUP_S3_ACCESS_KEY_ID: z.string().min(1),
    BACKUP_S3_SECRET_ACCESS_KEY: z.string().min(1),
    /** A second place, with another provider, for one backup of each week. */
    BACKUP_COPY_S3_ENDPOINT: https.optional(),
    BACKUP_COPY_S3_BUCKET: z.string().optional(),
    BACKUP_COPY_S3_REGION: z.string().default("auto"),
    BACKUP_COPY_S3_ACCESS_KEY_ID: z.string().optional(),
    BACKUP_COPY_S3_SECRET_ACCESS_KEY: z.string().optional(),
  })
  .refine((env) => new Set(copyKeys.map((key) => env[key] === undefined)).size === 1, {
    message: `Set all of these or none: ${copyKeys.join(", ")}`,
  });
export type OpsConfig = z.output<typeof opsSchema>;

export type StorageConfig = Pick<
  ApiConfig,
  "S3_ENDPOINT" | "S3_BUCKET" | "S3_REGION" | "S3_ACCESS_KEY_ID" | "S3_SECRET_ACCESS_KEY"
>;

type Env = Record<string, string | undefined>;

function read<T extends z.ZodType>(schema: T, env: Env): z.output<T> {
  // Coolify passes an empty string for a variable without a value.
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = schema.safeParse(filled);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `- ${issue.path.join(".")} ${issue.message}`);
  throw new Error(`The environment variables are not right:\n${problems.join("\n")}`);
}

export const readApiConfig = (env: Env = process.env) => read(apiSchema, env);
export const readWorkerConfig = (env: Env = process.env) => read(workerSchema, env);
export const readOpsConfig = (env: Env = process.env) => read(opsSchema, env);
export const readMigrateConfig = (env: Env = process.env) => read(migrateSchema, env);
