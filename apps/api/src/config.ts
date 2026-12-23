import { z } from "zod";

const databaseUrl = (role: string) =>
  z.url({ protocol: /^postgres(ql)?$/ }).refine((url) => new URL(url).username === role, {
    message: `Must sign in as ${role}, which the migration creates`,
  });

const shared = {
  APP_ENV: z.enum(["development", "staging", "production"]),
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
    TRUSTED_IP_HEADER: z.string().optional(),
  })
  .superRefine((env, context) => {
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
    // Without it, nothing limits how often a stranger asks for a code or guesses one.
    if (!env.TRUSTED_IP_HEADER) {
      context.addIssue({ code: "custom", message: "TRUSTED_IP_HEADER is missing" });
    }
    if (!env.PUBLIC_URL.startsWith("https://")) {
      context.addIssue({ code: "custom", message: "PUBLIC_URL must use https" });
    }
  });
export type ApiConfig = z.output<typeof apiSchema>;

const workerSchema = z.object({ ...shared, DATABASE_WORKER_URL: databaseUrl("usetarsee_worker") });
export type WorkerConfig = z.output<typeof workerSchema>;

const migrateSchema = z.object({
  DATABASE_ADMIN_URL: z.url(),
  DATABASE_URL: databaseUrl("usetarsee_app"),
  DATABASE_WORKER_URL: databaseUrl("usetarsee_worker"),
});
export type MigrateConfig = z.output<typeof migrateSchema>;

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
export const readMigrateConfig = (env: Env = process.env) => read(migrateSchema, env);
