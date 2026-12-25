// Settings for development and tests. The services in compose.dev.yml listen on
// this machine only, so these passwords protect nothing and may be public.
export const PORTS = { web: 4600, api: 4601, extensionTest: 4603, storybook: 4606 };

/** Where a sign-in returns to. They follow from apps/extension/ids.ts. */
export const AUTH_EXTENSION_REDIRECTS = {
  chrome: "https://ldifklbilnhmibiajkilokacjcgfielk.chromiumapp.org/",
  firefox: "https://bb76b47cecb8f3141b39679443075eb246b1c50f.extensions.allizom.org/",
};

const database = (role: string, name: string) => `postgres://${role}:dev@127.0.0.1:4632/${name}`;

export function devEnv(databaseName = "bugmata", mailFolder = ".dev/mail") {
  return {
    APP_ENV: "development",
    PORT: String(PORTS.api),
    APP_PUBLIC_URL: `http://localhost:${PORTS.web}`,
    DB_ADMIN_URL: database("postgres", databaseName),
    DB_APP_URL: database("bugmata_app", databaseName),
    DB_WORKER_URL: database("bugmata_worker", databaseName),
    AUTH_SECRET: "development-only-development-only",
    AUTH_EXTENSION_REDIRECTS: Object.values(AUTH_EXTENSION_REDIRECTS).join(","),
    MAIL_FROM: "bugmata <dev@localhost>",
    MAIL_FOLDER: mailFolder,
    S3_FILES_ENDPOINT: "http://127.0.0.1:4690",
    S3_FILES_BUCKET: "bugmata-dev",
    S3_FILES_REGION: "us-east-1",
    S3_FILES_ACCESS_KEY_ID: "dev",
    S3_FILES_SECRET_ACCESS_KEY: "devdevdev",
  };
}
