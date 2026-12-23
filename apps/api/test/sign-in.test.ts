import { expect, test } from "bun:test";
import { devEnv } from "../../../scripts/dev-env.ts";
import { readApiConfig } from "../src/config.ts";
import { startApi } from "./setup.ts";

const server = await startApi();
const ask = (email: string) =>
  server.post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
const enterCode = (email: string, otp: string) =>
  server.post("/api/auth/sign-in/email-otp", { email, otp });
const codeFor = (email: string) =>
  /\d{6}/.exec(server.mails.findLast((mail) => mail.to === email)!.text)![0];

test("a code works once, even when it is used many times at once", async () => {
  await ask("once@example.test");
  const code = codeFor("once@example.test");
  const answers = await Promise.all(
    Array.from({ length: 8 }, () => enterCode("once@example.test", code)),
  );
  expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
});

test("three wrong tries use up the code", async () => {
  await ask("guess@example.test");
  const code = codeFor("guess@example.test");
  const wrong = code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 3; i++) expect((await enterCode("guess@example.test", wrong)).ok).toBe(false);
  expect((await enterCode("guess@example.test", code)).ok).toBe(false);
});

test("the database does not hold the code", async () => {
  await ask("stored@example.test");
  const rows = await server.asOwner("select value from verifications");
  expect(rows.length).toBeGreaterThan(0);
  expect(JSON.stringify(rows)).not.toContain(codeFor("stored@example.test"));
});

test("the session cookie is hidden from scripts and other sites", async () => {
  await ask("cookie@example.test");
  const answer = await enterCode("cookie@example.test", codeFor("cookie@example.test"));
  const cookie = answer.headers.getSetCookie().find((line) => line.includes("session_token"))!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
});

test("other ways into Better Auth stay shut", async () => {
  for (const path of [
    "sign-up/email",
    "sign-in/email",
    "email-otp/reset-password",
    "change-email",
    "delete-user",
  ]) {
    expect((await server.post(`/api/auth/${path}`, {})).status).toBe(404);
  }
});

test("another site cannot use the cookie to change something", async () => {
  const { workspace } = await server.signIn("csrf@example.test");
  const path = `/api/v1/workspaces/${workspace.id}/projects`;
  for (const origin of ["https://evil.example", "null"]) {
    expect((await server.post(path, { name: "x" }, { origin })).status).toBe(403);
  }
});

test("one address on the network cannot ask for codes without end", async () => {
  const limited = await startApi({ TRUSTED_IP_HEADER: "x-real-ip" });
  const askFrom = (from: string) =>
    limited.post(
      "/api/auth/email-otp/send-verification-otp",
      { email: "victim@example.test", type: "sign-in" },
      { "x-real-ip": from },
    );
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await askFrom("192.0.2.1")).status);
  expect(statuses).toEqual([200, 200, 200, 429]);
  expect((await askFrom("192.0.2.2")).status).toBe(200);
});

test("a real server does not start without that limit", () => {
  const { MAIL_FOLDER: _, ...env } = devEnv();
  const real = {
    ...env,
    APP_ENV: "production",
    PUBLIC_URL: "https://app.example",
    SMTP_URL: "smtps://mail.example",
  };
  expect(() => readApiConfig(real)).toThrow("TRUSTED_IP_HEADER");
  expect(readApiConfig({ ...real, TRUSTED_IP_HEADER: "x-real-ip" }).APP_ENV).toBe("production");
});
