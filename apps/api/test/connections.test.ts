import { describe, expect, test } from "bun:test";
import * as api from "@bugmata/contract/client";
import { mayRedirectTo } from "../src/routes/connections.ts";
import { failureOf, newReport, startApi } from "./setup.ts";

const EXTENSION = "https://abcdefghijklmnop.chromiumapp.org/";
const server = await startApi({ AUTH_EXTENSION_REDIRECTS: `${EXTENSION}, https://two.example/` });
const ana = await server.signIn("ana@example.test");
const nobody: api.ClientSettings = { server: "", fetch: server.send };
const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
const errorOf = async (call: Promise<unknown>) => (await failureOf(call)).code;

/** What the CLI or the extension prepares before it opens the browser. */
function program(client: "cli" | "extension", redirect_uri: string) {
  const code_verifier = random();
  const code_challenge = new Bun.CryptoHasher("sha256").update(code_verifier).digest("base64url");
  return { code_verifier, asks: { client, redirect_uri, state: random(), code_challenge } };
}
const cli = () => program("cli", "http://127.0.0.1:53211/callback");

async function allow({ asks }: ReturnType<typeof program>) {
  const { redirect_to } = await api.answerConnection(
    { answer: "allow", ...asks, name: "CLI on laptop", project_id: ana.project.id },
    { client: ana.client },
  );
  const back = new URL(redirect_to);
  expect(back.searchParams.get("state")).toBe(asks.state);
  expect(back.searchParams.get("iss")).toBe(new URL(server.config.APP_PUBLIC_URL).origin);
  return { back, code: back.searchParams.get("code")! };
}
const finish = (code: string, code_verifier: string, redirect_uri: string) =>
  api.finishConnection({ code, code_verifier, redirect_uri }, { client: nobody });

describe("sign-in through the browser", () => {
  test("the CLI gets a token that reads and works, and can sign out", async () => {
    const it = cli();
    const allowed = await allow(it);
    expect(allowed.back.origin + allowed.back.pathname).toBe(it.asks.redirect_uri);
    const got = await finish(allowed.code, it.code_verifier, it.asks.redirect_uri);
    expect(got.project.id).toBe(ana.project.id);
    expect(got.token).toMatchObject({
      name: "CLI on laptop",
      scopes: ["reports:read", "reports:work"],
    });

    const days = (Date.parse(got.token.expires_at) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(Math.round(days)).toBe(90);

    const token = { ...nobody, token: got.secret };
    await api.listReports(ana.project.id, undefined, { client: token });
    await api.revokeThisToken({ client: token });
    expect(await errorOf(api.getMe({ client: token }))).toBe("not_signed_in");
  });

  test("the extension gets a token that only sends", async () => {
    const it = program("extension", EXTENSION);
    const got = await finish((await allow(it)).code, it.code_verifier, EXTENSION);
    const token = { ...nobody, token: got.secret };
    await newReport(token, ana.project.id);
    expect(await errorOf(api.listReports(ana.project.id, undefined, { client: token }))).toBe(
      "not_allowed",
    );
  });

  test("a refusal goes back without a code", async () => {
    const { client, redirect_uri, state } = cli().asks;
    const { redirect_to } = await api.answerConnection(
      { answer: "deny", client, redirect_uri, state },
      { client: ana.client },
    );
    const back = new URL(redirect_to).searchParams;
    expect([back.get("error"), back.get("state"), back.get("code")]).toEqual([
      "access_denied",
      state,
      null,
    ]);
  });

  test("a code works once, even when it is used many times at once", async () => {
    const it = cli();
    const allowed = await allow(it);
    const tries = await Promise.allSettled(
      Array.from({ length: 8 }, () => finish(allowed.code, it.code_verifier, it.asks.redirect_uri)),
    );
    expect(tries.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  });

  test("a stolen code is useless and is used up by the try", async () => {
    const it = cli();
    const allowed = await allow(it);
    expect(await errorOf(finish(allowed.code, random(), it.asks.redirect_uri))).toBe(
      "invalid_request",
    );
    expect(await errorOf(finish(allowed.code, it.code_verifier, it.asks.redirect_uri))).toBe(
      "invalid_request",
    );
  });

  test("another address, an old code or a person who left gets no token", async () => {
    const one = cli();
    const first = await allow(one);
    expect(
      await errorOf(finish(first.code, one.code_verifier, "http://127.0.0.1:1/callback")),
    ).toBe("invalid_request");

    const two = cli();
    const second = await allow(two);
    await server.asOwner("update connection_codes set expires_at = now()");
    expect(await errorOf(finish(second.code, two.code_verifier, two.asks.redirect_uri))).toBe(
      "invalid_request",
    );

    const leaver = await server.signIn("leaver@example.test");
    const three = cli();
    const { redirect_to } = await api.answerConnection(
      { answer: "allow", ...three.asks, name: "x", project_id: leaver.project.id },
      { client: leaver.client },
    );
    await server.asOwner("delete from memberships where user_id = $1", [leaver.me.person.id]);
    const third = new URL(redirect_to).searchParams.get("code")!;
    expect(await errorOf(finish(third, three.code_verifier, three.asks.redirect_uri))).toBe(
      "not_found",
    );
  });

  test("the database does not hold the code", async () => {
    const allowed = await allow(cli());
    const rows = await server.asOwner("select * from connection_codes");
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(allowed.code);
    const left = Math.max(...rows.map((row) => row.expires_at.getTime())) - Date.now();
    expect(left).toBeLessThanOrEqual(2 * 60 * 1000);
  });

  test("an unknown program is refused before anything goes there", async () => {
    for (const answer of ["allow", "deny"] as const) {
      const { asks } = program("extension", "https://evil.example/");
      const call = api.answerConnection(
        { answer, ...asks, name: "x", project_id: ana.project.id } as never,
        { client: ana.client },
      );
      expect(await errorOf(call)).toBe("invalid_request");
    }
  });

  test("only exact addresses count", () => {
    const cliMay = (address: string) => mayRedirectTo("cli", address, [EXTENSION]);
    expect(cliMay("http://127.0.0.1:8080/callback")).toBe(true);
    expect(cliMay("http://[::1]:8080/callback")).toBe(true);
    for (const address of [
      "http://127.0.0.1/callback",
      "http://127.0.0.1:99999/callback",
      "http://127.0.0.1:80@evil.example/callback",
      "http://127.0.0.1.evil.example:80/callback",
      "http://localhost:8080/callback",
      "http://127.0.0.1:8080/callback?next=x",
      "http://127.0.0.1:8080/callback\n",
      "https://evil.example/callback",
      EXTENSION,
    ]) {
      expect([address, cliMay(address)]).toEqual([address, false]);
    }
    expect(mayRedirectTo("extension", EXTENSION, [EXTENSION])).toBe(true);
    expect(mayRedirectTo("extension", `${EXTENSION}x`, [EXTENSION])).toBe(false);
    expect(mayRedirectTo("extension", "http://127.0.0.1:8080/callback", [EXTENSION])).toBe(false);
  });
});
