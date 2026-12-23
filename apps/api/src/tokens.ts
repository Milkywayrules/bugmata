import type { AccessToken, TokenScope } from "@usetarsee/contract";
import { eq } from "drizzle-orm";
import { hashSecret, newSecret } from "./actor.ts";
import { lockWorkspace, type Transaction } from "./db/client.ts";
import { accessTokens, projects } from "./db/schema.ts";
import { notFound } from "./failure.ts";
import { newId } from "./id.ts";

export const showToken = (token: typeof accessTokens.$inferSelect): AccessToken => ({
  id: token.id,
  name: token.name,
  scopes: token.scopes,
  created_at: token.createdAt.toISOString(),
  expires_at: token.expiresAt.toISOString(),
  last_used_at: token.lastUsedAt?.toISOString() ?? null,
});

/** Makes a token for a project that this person can open. The secret exists only here. */
export async function makeToken(
  tx: Transaction,
  wanted: {
    userId: string;
    projectId: string;
    name: string;
    scopes: readonly TokenScope[];
    days: number;
  },
) {
  const find = () => tx.select().from(projects).where(eq(projects.id, wanted.projectId));
  const [seen] = await find();
  // Someone who is being removed right now must not end up with a new token.
  if (seen) await lockWorkspace(tx, seen.workspaceId);
  const [project] = await find();
  if (!project) throw notFound("project");
  const secret = newSecret();
  const [token] = await tx
    .insert(accessTokens)
    .values({
      id: newId("tok"),
      workspaceId: project.workspaceId,
      projectId: project.id,
      userId: wanted.userId,
      name: wanted.name,
      scopes: [...new Set(wanted.scopes)],
      secretHash: hashSecret(secret),
      expiresAt: new Date(Date.now() + wanted.days * 24 * 60 * 60 * 1000),
    })
    .returning();
  return { token: showToken(token!), secret, project };
}
