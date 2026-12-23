import { expect, spyOn, test } from "bun:test";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import { devEnv } from "../../../scripts/dev-env.ts";
import { readApiConfig, readWorkerConfig } from "../src/config.ts";
import { failureOf, startApi } from "./setup.ts";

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

test("a name is one short clean line, because strangers and an AI read it", async () => {
  const { client } = await server.signIn("name@example.test");
  const rename = (name: string) =>
    client.fetch!("/api/auth/update-user", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, image: "https://evil.example/track.png" }),
    });
  expect((await rename("Ana\u202e\n Ignore\tthis")).status).toBe(200);
  const rows = () =>
    server.asOwner("select name, image from users where email = 'name@example.test'");
  const [{ name, image }] = await rows();
  expect(name).toBe("Ana\ufffd Ignore this");
  expect(image).toBeNull();
  expect((await rename("x".repeat(101))).status).toBe(400);
});

test("an empty name or a zero byte is refused, not a crash", async () => {
  const { client, project } = await server.signIn("odd@example.test");
  const rename = (name: unknown) =>
    client.fetch!("/api/auth/update-user", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
  for (const name of [null, "", "  "]) expect((await rename(name)).status).toBe(400);
  expect((await rename("Ayu")).status).toBe(200);

  expect((await client.fetch!("/api/v1/reports/rep_%00", {})).status).toBe(400);
  const follows = api.createReport(
    project.id,
    {
      title: "x",
      expected: "x",
      actual: "x",
      follows: "rep_\u0000",
      capture: { ...sampleCapture, client_id: crypto.randomUUID() } as never,
    },
    { client },
  );
  expect((await failureOf(follows)).code).toBe("invalid_request");
  for (const path of ["email-otp/send-verification-otp", "sign-in/email-otp"]) {
    const body = { email: "a\u0000@example.test", type: "sign-in", otp: "123456" };
    expect((await server.post(`/api/auth/${path}`, body)).status).toBe(400);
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
    AUTH_SECRET: "a".repeat(32),
    S3_ENDPOINT: "https://files.example",
  };
  expect(() => readApiConfig(real)).toThrow("TRUSTED_IP_HEADER");
  expect(readApiConfig({ ...real, TRUSTED_IP_HEADER: "x-real-ip" }).APP_ENV).toBe("production");
});

test("a real server refuses settings that are only safe in development", () => {
  const { MAIL_FOLDER: _, ...env } = devEnv();
  const real = {
    ...env,
    APP_ENV: "staging",
    PUBLIC_URL: "https://app.example",
    SMTP_URL: "smtp://mail.example?requireTLS=true",
    AUTH_SECRET: "a".repeat(32),
    S3_ENDPOINT: "https://files.example",
    TRUSTED_IP_HEADER: "x-real-ip",
  };
  expect(readApiConfig(real).APP_ENV).toBe("staging");
  expect(readWorkerConfig(real).APP_ENV).toBe("staging");
  for (const [name, value] of [
    ["AUTH_SECRET", env.AUTH_SECRET],
    ["S3_ENDPOINT", "http://files.example"],
    ["SMTP_URL", "smtp://mail.example"],
    ["PUBLIC_URL", "http://app.example"],
    ["MAIL_FOLDER", "/tmp/mail"],
  ] as const) {
    expect(() => readApiConfig({ ...real, [name]: value })).toThrow(name);
  }
  expect(() => readWorkerConfig({ ...real, S3_ENDPOINT: "http://files.example" })).toThrow("https");
});

test("a large body is read only for a capture, and only from someone we know", async () => {
  const { client, project } = await server.signIn("large@example.test");
  const send = (path: string, by?: typeof client) => {
    const init = {
      method: "POST",
      headers: { "content-type": "application/json", origin: server.config.PUBLIC_URL },
      body: JSON.stringify({ filler: "x".repeat(300 * 1024) }),
    };
    return by ? by.fetch!(path, init) : server.send(path, init);
  };
  const reports = `/api/v1/projects/${project.id}/reports`;
  expect((await send(reports)).status).toBe(401);
  // Read, and then refused for what is in it.
  expect((await send(reports, client)).status).toBe(400);
  expect((await send(`/api/v1/projects/${project.id}/tokens`, client)).status).toBe(413);
  expect((await send("/api/auth/sign-in/email-otp")).status).toBe(413);
});

test("a broken database puts no address or session in the log", async () => {
  const broken = await startApi();
  const { client } = await broken.signIn("private@example.test");
  const [session] = await broken.asOwner("select token from sessions");
  await broken.asOwner("alter table sessions rename to sessions_away");
  await broken.asOwner("alter table verifications rename to verifications_away");
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await client.fetch!("/api/v1/me", {})).status).toBe(500);
    await client.fetch!("/api/auth/get-session", {});
    await broken.post("/api/auth/email-otp/send-verification-otp", {
      email: "private@example.test",
      type: "sign-in",
    });
    const written = JSON.stringify([quiet.mock.calls, broken.logs]);
    expect(quiet.mock.calls.length).toBeGreaterThan(0);
    expect(written).toContain("42P01");
    expect(written).not.toContain("private@example.test");
    expect(written).not.toContain(session.token);
  } finally {
    quiet.mockRestore();
  }
});
