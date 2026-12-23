// Settings for development and tests. The services in compose.dev.yml listen on
// this machine only, so these passwords protect nothing and may be public.
export const PORTS = { web: 4600, api: 4601, extensionTest: 4603, storybook: 4606 };

/** Where a sign-in returns to. They follow from apps/extension/ids.ts. */
export const EXTENSION_REDIRECTS = {
  chrome: "https://ldifklbilnhmibiajkilokacjcgfielk.chromiumapp.org/",
  firefox: "https://62d81f7ff5dd1d6e9170fa133461573aec26ae9b.extensions.allizom.org/",
};

const database = (role: string, name: string) => `postgres://${role}:dev@127.0.0.1:4632/${name}`;

export function devEnv(databaseName = "usetarsee", mailFolder = ".dev/mail") {
  return {
    APP_ENV: "development",
    PORT: String(PORTS.api),
    PUBLIC_URL: `http://localhost:${PORTS.web}`,
    DATABASE_ADMIN_URL: database("postgres", databaseName),
    DATABASE_URL: database("usetarsee_app", databaseName),
    DATABASE_WORKER_URL: database("usetarsee_worker", databaseName),
    AUTH_SECRET: "development-only-development-only",
    EXTENSION_REDIRECTS: Object.values(EXTENSION_REDIRECTS).join(","),
    MAIL_FROM: "usetarsee <dev@localhost>",
    MAIL_FOLDER: mailFolder,
    S3_ENDPOINT: "http://127.0.0.1:4690",
    S3_BUCKET: "usetarsee-dev",
    S3_REGION: "us-east-1",
    S3_ACCESS_KEY_ID: "dev",
    S3_SECRET_ACCESS_KEY: "devdevdev",
  };
}
