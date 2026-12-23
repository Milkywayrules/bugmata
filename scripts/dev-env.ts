// Settings for development and tests. The services in compose.dev.yml listen on
// this machine only, so these passwords protect nothing and may be public.
export const PORTS = { web: 4600, api: 4601, storybook: 4606 };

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
    MAIL_FROM: "usetarsee <dev@localhost>",
    MAIL_FOLDER: mailFolder,
    S3_ENDPOINT: "http://127.0.0.1:4690",
    S3_BUCKET: "usetarsee-dev",
    S3_REGION: "us-east-1",
    S3_ACCESS_KEY_ID: "dev",
    S3_SECRET_ACCESS_KEY: "devdevdev",
  };
}
