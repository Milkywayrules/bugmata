import { afterAll } from "bun:test";
import type { ClientSettings } from "@usetarsee/contract/client";
import * as api from "@usetarsee/contract/client";
import { sampleCapture } from "@usetarsee/contract/samples";
import { Client } from "pg";
import { devEnv } from "../../../scripts/dev-env.ts";
import { createApp } from "../src/app.ts";
import { createAuth } from "../src/auth.ts";
import { readApiConfig, readMigrateConfig, readWorkerConfig } from "../src/config.ts";
import { connect } from "../src/db/client.ts";
import { migrate } from "../src/db/migrate.ts";
import type { Mail } from "../src/mail.ts";
import { createStorage } from "../src/storage.ts";

/** Sends the sample capture as a new report. */
export const newReport = (client: ClientSettings, projectId: string, change: object = {}) =>
  api.createReport(
    projectId,
    {
      title: "Total is wrong",
      expected: "The total is zero",
      actual: "The discount stays",
      capture: { ...sampleCapture, client_id: crypto.randomUUID(), ...change } as never,
    },
    { client },
  );

/** Bytes that start like a real file of this type, and are as long as asked. */
export function fileOf(type: "image/png" | "video/webm", bytes: number) {
  const starts = {
    "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    "video/webm": [0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d],
  };
  const file = new Uint8Array(bytes);
  file.set(starts[type]);
  return file;
}

/** A real server on its own new database. Needs `bun scripts/dev-services.ts`. */
export async function startApi(change: Record<string, string> = {}) {
  const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  const env = { ...devEnv(name), ...change };
  const admin = new Client({ connectionString: devEnv("postgres").DATABASE_ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await migrate(readMigrateConfig(env));

  const config = readApiConfig(env);
  const { pool, db } = connect(config.DATABASE_URL);
  const worker = connect(readWorkerConfig(env).DATABASE_WORKER_URL, 2);
  const mails: Mail[] = [];
  const mailServer = { works: true };
  const logs: Record<string, unknown>[] = [];
  const storage = createStorage(config);
  const sendMail = async (mail: Mail) => {
    if (!mailServer.works) throw new Error("The mail server refused: 550");
    mails.push(mail);
  };
  const auth = createAuth(config, db, sendMail);
  const app = createApp({ config, db, auth, sendMail, storage }, (entry) => void logs.push(entry));

  afterAll(async () => {
    await pool.end();
    await worker.pool.end();
    // Give PostgreSQL a moment to notice that the connections are closed.
    await Bun.sleep(50);
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  });

  const send = async (path: string, init: RequestInit = {}) => app.request(path, init);
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    send(path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.PUBLIC_URL,
        "x-real-ip": "127.0.0.1",
        ...headers,
      },
      body: JSON.stringify(body),
    });

  const codeFor = (email: string) =>
    /\d{6}/.exec(mails.findLast((mail) => mail.to === email)?.text ?? "")?.[0] ?? "";

  /** The sign-in page in one browser, which keeps its cookies like a real one. */
  function browser(ip = "127.0.0.1") {
    const cookies = new Map<string, string>();
    const cookie = () => [...cookies].map((pair) => pair.join("=")).join("; ");
    const call = async (path: string, body: object) => {
      const headers = { "x-real-ip": ip, ...(cookies.size > 0 && { cookie: cookie() }) };
      const answer = await post(`/api/auth/${path}`, body, headers);
      for (const line of answer.headers.getSetCookie()) {
        const [, key, value] = /^([^=]+)=([^;]*)/.exec(line)!;
        cookies.set(key!, value!);
      }
      return answer;
    };
    return {
      cookie,
      forget: (part: string) => {
        for (const key of cookies.keys()) if (key.includes(part)) cookies.delete(key);
      },
      ask: (email: string, type = "sign-in") =>
        call("email-otp/send-verification-otp", { email, type }),
      enter: (email: string, otp: string) => call("sign-in/email-otp", { email, otp }),
    };
  }

  /** Signs in the way a person does: asks for a code and types it. */
  async function signIn(email: string, from = browser()) {
    await from.ask(email);
    const answer = await from.enter(email, codeFor(email));
    if (!answer.ok) throw new Error(`Sign-in failed: ${await answer.text()}`);
    const cookie = from.cookie();
    const client: ClientSettings = {
      server: "",
      fetch: (url, init) => {
        const headers = new Headers(init.headers);
        headers.set("cookie", cookie);
        headers.set("origin", config.PUBLIC_URL);
        return send(url, { ...init, headers });
      },
    };
    const me = await api.getMe({ client });
    return { client, me, project: me.workspaces[0]!.projects[0]!, workspace: me.workspaces[0]! };
  }

  async function tokenFor(
    client: ClientSettings,
    projectId: string,
    scopes: ("reports:read" | "reports:create" | "reports:work")[],
  ): Promise<ClientSettings> {
    const { secret } = await api.createToken(projectId, { name: "test", scopes }, { client });
    return { server: "", token: secret, fetch: send };
  }

  return {
    app,
    config,
    db,
    worker: worker.db,
    storage,
    mails,
    mailServer,
    logs,
    send,
    post,
    browser,
    codeFor,
    signIn,
    tokenFor,
    /** Runs SQL as the owner of the database, past all row security. */
    async asOwner(sql: string, values: unknown[] = []) {
      const client = new Client({ connectionString: env.DATABASE_ADMIN_URL });
      await client.connect();
      try {
        return (await client.query(sql, values)).rows;
      } finally {
        await client.end();
      }
    },
  };
}

/** The error of a call that should fail. */
export async function failureOf(call: Promise<unknown>): Promise<api.ApiError> {
  try {
    await call;
  } catch (error) {
    if (error instanceof api.ApiError) return error;
    throw error;
  }
  throw new Error("The call should have failed");
}
