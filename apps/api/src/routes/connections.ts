import type { OpenAPIHono } from "@hono/zod-openapi";
import { CONNECTION_SCOPES, type ConnectionClient } from "@bugmata/contract";
import { routes } from "@bugmata/contract/routes";
import { eq, sql } from "drizzle-orm";
import { type AppEnv, enter, hashSecret } from "../actor.ts";
import { asPerson } from "../db/client.ts";
import { accessTokens, connectionCodes, projects } from "../db/schema.ts";
import { Failure, notFound } from "../failure.ts";
import type { Services } from "../services.ts";
import { makeToken } from "../tokens.ts";
import { showProject } from "./account.ts";

const CODE_SECONDS = 2 * 60;
const TOKEN_DAYS = 90;

/** The CLI listens on this machine. A website cannot take the address of an extension. */
export function mayRedirectTo(
  client: ConnectionClient,
  address: string,
  extensionAddresses: readonly string[],
): boolean {
  if (client === "extension") return extensionAddresses.includes(address);
  return (
    /^http:\/\/(127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/callback$/.test(address) &&
    URL.canParse(address)
  );
}

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const challengeOf = (verifier: string) =>
  base64url(new Bun.CryptoHasher("sha256").update(verifier).digest());

export function connectionRoutes(app: OpenAPIHono<AppEnv>, { db, config }: Services): void {
  app.openapi(routes.answerConnection, async (c) => {
    const answer = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    if (!mayRedirectTo(answer.client, answer.redirect_uri, config.AUTH_EXTENSION_REDIRECTS)) {
      const message = "This server does not know the program that is asking.";
      throw new Failure("invalid_request", message, [{ path: "redirect_uri", message }]);
    }
    const back = new URL(answer.redirect_uri);
    back.searchParams.set("state", answer.state);
    // Says who answers. Otherwise a hostile server could pass a sign-in on to us and get the code.
    back.searchParams.set("iss", new URL(config.APP_PUBLIC_URL).origin);
    if (answer.answer === "deny") {
      back.searchParams.set("error", "access_denied");
      return c.json({ redirect_to: back.href }, 200);
    }

    const code = base64url(crypto.getRandomValues(new Uint8Array(32)));
    await run(async (tx) => {
      const [project] = await tx.select().from(projects).where(eq(projects.id, answer.project_id));
      if (!project) throw notFound("project");
      await tx.insert(connectionCodes).values({
        codeHash: hashSecret(code),
        workspaceId: project.workspaceId,
        projectId: project.id,
        userId: actor.userId,
        client: answer.client,
        name: answer.name,
        redirectUri: answer.redirect_uri,
        codeChallenge: answer.code_challenge,
        expiresAt: new Date(Date.now() + CODE_SECONDS * 1000),
      });
    });
    back.searchParams.set("code", code);
    return c.json({ redirect_to: back.href }, 200);
  });

  app.openapi(routes.finishConnection, async (c) => {
    const { code, code_verifier, redirect_uri } = c.req.valid("json");
    // On its own and not in the transaction below, so that a wrong try also uses the code up.
    const { rows } = await db.execute<{
      user_id: string;
      project_id: string;
      client: ConnectionClient;
      name: string;
      redirect_uri: string;
      code_challenge: string;
    }>(sql`select * from app.use_connection_code(${hashSecret(code)})`);
    const asked = rows[0];
    if (
      !asked ||
      asked.redirect_uri !== redirect_uri ||
      asked.code_challenge !== challengeOf(code_verifier)
    ) {
      throw new Failure("invalid_request", "This sign-in has expired. Start it again.");
    }
    const { token, secret, project } = await asPerson(db, { userId: asked.user_id }, (tx) =>
      makeToken(tx, {
        userId: asked.user_id,
        projectId: asked.project_id,
        name: asked.name,
        scopes: CONNECTION_SCOPES[asked.client],
        days: TOKEN_DAYS,
      }),
    );
    return c.json({ token, secret, project: showProject(project) }, 201);
  });

  app.openapi(routes.revokeThisToken, async (c) => {
    const { actor, run } = await enter(c, db, ["reports:read", "reports:create", "reports:work"]);
    const { token } = actor;
    if (!token) throw new Failure("invalid_request", "Send the token that should stop working.");
    await run((tx) =>
      tx.update(accessTokens).set({ revokedAt: new Date() }).where(eq(accessTokens.id, token.id)),
    );
    return c.json({ revoked: true as const }, 200);
  });
}
