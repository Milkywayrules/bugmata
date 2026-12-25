import { expect, spyOn, test } from "bun:test";
import * as api from "@bugmata/contract/client";
import { sampleCapture } from "@bugmata/contract/samples";
import { devEnv } from "../../../scripts/dev-env.ts";
import { readApiConfig, readWorkerConfig } from "../src/config.ts";
import { takeErrors } from "../src/log.ts";
import { failureOf, startApi } from "./setup.ts";

const server = await startApi();
const { codeFor } = server;

test("a code works once, even when it is used many times at once", async () => {
  const email = "once@example.test";
  // Someone who is new is also stopped by the unique address.
  await server.signIn(email);
  const mine = server.browser();
  await mine.ask(email);
  const code = codeFor(email);
  const answers = await Promise.all([1, 2, 3].map(() => mine.enter(email, code)));
  expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
  expect((await mine.enter(email, code)).status).toBe(400);
});

test("three wrong tries use up the code, also when they come at once", async () => {
  const email = "guess@example.test";
  const mine = server.browser();
  await mine.ask(email);
  const code = codeFor(email);
  const wrong = code === "000000" ? "000001" : "000000";
  await Promise.all([1, 2, 3].map(() => mine.enter(email, wrong)));
  expect((await mine.enter(email, code)).status).toBe(400);
  await mine.ask(email);
  expect((await mine.enter(email, codeFor(email))).status).toBe(200);
});

test("a new person may come in with two browsers at once", async () => {
  const email = "twice@example.test";
  const browsers = [server.browser(), server.browser(), server.browser()];
  const codes: string[] = [];
  for (const one of browsers) {
    await one.ask(email);
    codes.push(codeFor(email));
  }
  const answers = await Promise.all(browsers.map((one, i) => one.enter(email, codes[i]!)));
  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
});

test("an address that is not verified does not get in", async () => {
  const email = "unverified@example.test";
  await server.signIn(email);
  await server.asOwner("update users set email_verified = false where email = $1", [email]);
  const mine = server.browser();
  await mine.ask(email);
  expect((await mine.enter(email, codeFor(email))).status).toBe(400);
});

test("a stranger can neither replace a code nor use up its tries", async () => {
  const email = "calm@example.test";
  const mine = server.browser();
  const stranger = server.browser();
  await mine.ask(email);
  const code = codeFor(email);
  await stranger.ask(email);
  for (let i = 0; i < 4; i++) expect((await stranger.enter(email, code)).status).toBe(400);
  expect((await server.browser().enter(email, code)).status).toBe(400);
  expect((await mine.enter("other@example.test", code)).status).toBe(400);
  expect((await mine.enter(email, code)).status).toBe(200);
});

test("only the newest code of a browser works, and not after its time", async () => {
  const email = "newest@example.test";
  const mine = server.browser();
  await mine.ask(email);
  const old = codeFor(email);
  await mine.ask(email);
  const fresh = codeFor(email);
  if (old !== fresh) expect((await mine.enter(email, old)).status).toBe(400);
  await server.asOwner("update verifications set expires_at = now()");
  expect((await mine.enter(email, fresh)).status).toBe(400);
});

test("a code that could not be sent says so, and an earlier one still works", async () => {
  const email = "outage@example.test";
  const mine = server.browser();
  await mine.ask(email);
  server.mailServer.works = false;
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await mine.ask(email)).status).toBe(503);
    expect(JSON.stringify(quiet.mock.calls)).toContain("code-mail");
    expect(JSON.stringify(quiet.mock.calls)).not.toContain(email);
  } finally {
    server.mailServer.works = true;
    quiet.mockRestore();
  }
  expect((await mine.enter(email, codeFor(email))).status).toBe(200);
});

test("the database holds neither the code nor the secret of the browser", async () => {
  const email = "stored@example.test";
  const mine = server.browser();
  await mine.ask(email);
  const rows = await server.asOwner("select identifier, value from verifications");
  expect(rows.length).toBeGreaterThan(0);
  for (const secret of [codeFor(email), email, mine.cookie().split("=")[1]!]) {
    expect(JSON.stringify(rows)).not.toContain(secret);
  }
});

test("the cookies are hidden from scripts and other sites", async () => {
  const mine = server.browser();
  const asked = await mine.ask("cookie@example.test");
  const answer = await mine.enter("cookie@example.test", codeFor("cookie@example.test"));
  const cookies = [...asked.headers.getSetCookie(), ...answer.headers.getSetCookie()];
  for (const name of ["code_browser", "session_token", "known_"]) {
    const cookie = cookies.find((line) => line.includes(name));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  }
  // The page never needs the session itself.
  expect(await answer.json()).toEqual({ success: true });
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
  const limited = await startApi({ AUTH_TRUSTED_IP_HEADER: "x-real-ip" });
  const askFrom = async (ip: string) =>
    (await limited.browser(ip).ask("victim@example.test")).status;
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push(await askFrom("192.0.2.1"));
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  expect(await askFrom("192.0.2.2")).toBe(200);
});

test("a real server does not start without that limit", () => {
  const { MAIL_FOLDER: _, ...env } = devEnv();
  const real = {
    ...env,
    APP_ENV: "production",
    APP_PUBLIC_URL: "https://app.example",
    MAIL_SMTP_URL: "smtps://mail.example",
    AUTH_SECRET: "a".repeat(32),
    S3_FILES_ENDPOINT: "https://files.example",
    AUTH_EXTENSION_REDIRECTS: "",
  };
  expect(() => readApiConfig(real)).toThrow("AUTH_TRUSTED_IP_HEADER");
  expect(readApiConfig({ ...real, AUTH_TRUSTED_IP_HEADER: "x-real-ip" }).APP_ENV).toBe(
    "production",
  );
});

test("a real server refuses settings that are only safe in development", () => {
  const { MAIL_FOLDER: _, ...env } = devEnv();
  const real = {
    ...env,
    APP_ENV: "staging",
    APP_PUBLIC_URL: "https://app.example",
    MAIL_SMTP_URL: "smtp://mail.example?requireTLS=true",
    AUTH_SECRET: "a".repeat(32),
    S3_FILES_ENDPOINT: "https://files.example",
    AUTH_TRUSTED_IP_HEADER: "x-real-ip",
  };
  expect(readApiConfig(real).APP_ENV).toBe("staging");
  expect(readWorkerConfig(real).APP_ENV).toBe("staging");
  for (const [name, value] of [
    ["AUTH_SECRET", env.AUTH_SECRET],
    ["S3_FILES_ENDPOINT", "http://files.example"],
    ["MAIL_SMTP_URL", "smtp://mail.example"],
    ["APP_PUBLIC_URL", "http://app.example"],
    ["MAIL_FOLDER", "/tmp/mail"],
  ] as const) {
    expect(() => readApiConfig({ ...real, [name]: value })).toThrow(name);
  }
  // Left behind, these would keep a password in the worker or turn something off unseen.
  for (const name of [
    "DATABASE_ADMIN_URL",
    "HEARTBEAT_URL",
    "BACKUP_COPY_S3_ENDPOINT",
    "S3_REGION",
    "EXTENSION_REDIRECTS",
  ]) {
    const start = () => readWorkerConfig({ ...real, [name]: "a-secret-value" });
    expect(start).toThrow(`${name} is an old name`);
    expect(start).not.toThrow("a-secret-value");
    expect(readWorkerConfig({ ...real, [name]: "" }).APP_ENV).toBe("staging");
  }
  // Staging is for our own builds, so only production refuses the ids that are public.
  for (const address of env.AUTH_EXTENSION_REDIRECTS.split(",")) {
    const production = { ...real, APP_ENV: "production", AUTH_EXTENSION_REDIRECTS: address };
    expect(() => readApiConfig(production)).toThrow("AUTH_EXTENSION_REDIRECTS");
  }
  expect(() => readWorkerConfig({ ...real, S3_FILES_ENDPOINT: "http://files.example" })).toThrow(
    "https",
  );
});

test("a large body is read only for a capture, and only from someone we know", async () => {
  const { client, project } = await server.signIn("large@example.test");
  const send = (path: string, by?: typeof client) => {
    const init = {
      method: "POST",
      headers: { "content-type": "application/json", origin: server.config.APP_PUBLIC_URL },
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
    expect((await broken.browser().ask("private@example.test")).status).toBe(500);
    const written = JSON.stringify([quiet.mock.calls, broken.logs]);
    expect(quiet.mock.calls.length).toBeGreaterThan(0);
    expect(written).toContain("42P01");
    expect(written).not.toContain("private@example.test");
    expect(written).not.toContain(session.token);
  } finally {
    quiet.mockRestore();
  }
});

test("sign-out ends the session, or says that it did not", async () => {
  const email = "leaver@example.test";
  const mine = server.browser();
  const { client } = await server.signIn(email, mine);
  const signOut = (headers = {}) =>
    server.post("/api/auth/sign-out", {}, { cookie: mine.cookie(), ...headers });
  const stillIn = async () => (await api.getMe({ client })).person.email === email;

  // Another site cannot do it for someone, and cannot make us raise an alert.
  takeErrors();
  expect((await signOut({ origin: "https://other.test" })).status).toBe(403);
  expect(takeErrors()).toBeUndefined();
  expect(await stillIn()).toBeTrue();

  await server.asOwner(`
    create function broken() returns trigger language plpgsql as $$ begin raise 'broken'; end $$;
    create trigger broken before delete on sessions for each row execute function broken();`);
  const failed = await signOut();
  await server.asOwner("drop trigger broken on sessions; drop function broken");
  expect(await stillIn()).toBeTrue();
  expect(failed.status).toBe(500);
  // The browser keeps its cookie, so the person can try again.
  expect(failed.headers.getSetCookie()).toEqual([]);

  const done = await signOut();
  expect(done.status).toBe(200);
  expect(done.headers.getSetCookie().join()).toContain("Max-Age=0");
  expect((await failureOf(api.getMe({ client }))).status).toBe(401);
  // Once more, such as from a second tab, is no mistake.
  expect((await signOut()).status).toBe(200);
});
