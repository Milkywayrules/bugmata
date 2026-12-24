import type { OpenAPIHono } from "@hono/zod-openapi";
import { routes } from "@usetarsee/contract/routes";
import { and, asc, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { type Actor, type AppEnv, enter } from "../actor.ts";
import { lockWorkspace, type Transaction } from "../db/client.ts";
import { accessTokens, invitations, memberships, users, workspaces } from "../db/schema.ts";
import { Failure, notFound } from "../failure.ts";
import { newId } from "../id.ts";
import { take, takeMail, takeOrFail } from "../limits.ts";
import { log } from "../log.ts";
import { isRefusedAddress } from "../mail.ts";
import type { Services } from "../services.ts";

const INVITATION_DAYS = 7;

type Membership = typeof memberships.$inferSelect;
const isMembership = (workspaceId: string, userId: string) =>
  and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId));

async function membershipOf(tx: Transaction, workspaceId: string, userId: string) {
  const [row] = await tx.select().from(memberships).where(isMembership(workspaceId, userId));
  return row;
}

async function enterWorkspace(tx: Transaction, workspaceId: string, actor: Actor) {
  const mine = await membershipOf(tx, workspaceId, actor.userId);
  if (!mine) throw notFound("workspace");
  return mine;
}

const mayManage = (mine: Membership, role: Membership["role"]) =>
  mine.role === "owner" || (mine.role === "admin" && role === "member");

async function keepAnOwner(tx: Transaction, leaving: Membership) {
  if (leaving.role !== "owner") return;
  const [other] = await tx
    .select({ id: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.workspaceId, leaving.workspaceId),
        eq(memberships.role, "owner"),
        ne(memberships.userId, leaving.userId),
      ),
    )
    .limit(1);
  if (!other) {
    throw new Failure("not_allowed", "A workspace needs an owner. Make someone else owner first.");
  }
}

/** Takes back what this person sent and may no longer send. Otherwise it would work again later. */
async function dropInvitationsOf(tx: Transaction, was: Membership, role?: Membership["role"]) {
  if (was.role === "member" || role === "owner") return;
  await tx
    .delete(invitations)
    .where(
      and(
        eq(invitations.workspaceId, was.workspaceId),
        eq(invitations.invitedBy, was.userId),
        role === "admin" ? eq(invitations.role, "admin") : undefined,
      ),
    );
}

const showInvitation = (row: typeof invitations.$inferSelect) => ({
  id: row.id,
  email: row.email,
  role: row.role,
  is_qa: row.isQa,
  invited_by: row.invitedBy,
  created_at: row.createdAt.toISOString(),
  expires_at: row.expiresAt.toISOString(),
});

export function workspaceRoutes(
  app: OpenAPIHono<AppEnv>,
  { db, config, sendMail }: Services,
): void {
  app.openapi(routes.renameWorkspace, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { name } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    await run(async (tx) => {
      const mine = await enterWorkspace(tx, workspaceId, actor);
      if (mine.role === "member") {
        throw new Failure("not_allowed", "Only an owner or admin can rename a workspace.");
      }
      await tx.update(workspaces).set({ name }).where(eq(workspaces.id, workspaceId));
    });
    return c.json({ id: workspaceId, name }, 200);
  });

  app.openapi(routes.updateMember, async (c) => {
    const { workspaceId, memberId } = c.req.valid("param");
    const { role, is_qa: isQa } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    const member = await run(async (tx) => {
      await lockWorkspace(tx, workspaceId);
      const mine = await enterWorkspace(tx, workspaceId, actor);
      const theirs = await membershipOf(tx, workspaceId, memberId);
      if (!theirs) throw notFound("member");
      if (!mayManage(mine, theirs.role) || !mayManage(mine, role ?? theirs.role)) {
        throw new Failure("not_allowed", "Your role does not allow this change.");
      }
      if (role && role !== "owner") await keepAnOwner(tx, theirs);
      if (role) await dropInvitationsOf(tx, theirs, role);
      const [changed] = await tx
        .update(memberships)
        .set({ role, isQa })
        .where(isMembership(workspaceId, memberId))
        .returning();
      const [person] = await tx
        .select({ name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, memberId));
      return { id: memberId, ...person!, role: changed!.role, is_qa: changed!.isQa };
    });
    return c.json(member, 200);
  });

  app.openapi(routes.removeMember, async (c) => {
    const { workspaceId, memberId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    await run(async (tx) => {
      await lockWorkspace(tx, workspaceId);
      const mine = await enterWorkspace(tx, workspaceId, actor);
      const theirs = await membershipOf(tx, workspaceId, memberId);
      if (!theirs) throw notFound("member");
      if (memberId !== actor.userId && !mayManage(mine, theirs.role)) {
        throw new Failure("not_allowed", "Your role does not allow you to remove this member.");
      }
      await keepAnOwner(tx, theirs);
      // Otherwise the old tokens would work again after a new invitation.
      await tx
        .update(accessTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(accessTokens.workspaceId, workspaceId),
            eq(accessTokens.userId, memberId),
            isNull(accessTokens.revokedAt),
          ),
        );
      await dropInvitationsOf(tx, theirs);
      await tx.delete(memberships).where(isMembership(workspaceId, memberId));
    });
    return c.json({ removed: true as const }, 200);
  });

  app.openapi(routes.listInvitations, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    const rows = await run(async (tx) => {
      const mine = await enterWorkspace(tx, workspaceId, actor);
      if (mine.role === "member") {
        throw new Failure("not_allowed", "Only an owner or admin can see invitations.");
      }
      return tx
        .select()
        .from(invitations)
        .where(
          and(
            eq(invitations.workspaceId, workspaceId),
            gt(invitations.expiresAt, sql`now()`),
            sql`app.may_invite(${invitations.invitedBy}, ${invitations.workspaceId}, ${invitations.role})`,
          ),
        )
        .orderBy(asc(invitations.createdAt));
    });
    return c.json({ invitations: rows.map(showInvitation) }, 200);
  });

  app.openapi(routes.createInvitation, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { email, role, is_qa: isQa } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    const { invitation, inviter } = await run(async (tx) => {
      await lockWorkspace(tx, workspaceId);
      const mine = await enterWorkspace(tx, workspaceId, actor);
      if (!mayManage(mine, role)) {
        throw new Failure(
          "not_allowed",
          role === "admin"
            ? "Only an owner can invite an admin."
            : "Only an owner or admin can invite people.",
        );
      }
      const [already] = await tx
        .select({ id: users.id })
        .from(users)
        .innerJoin(memberships, eq(memberships.userId, users.id))
        .where(and(eq(memberships.workspaceId, workspaceId), eq(users.email, email)));
      if (already) {
        const message = "This person is already in the workspace.";
        throw new Failure("invalid_request", message, [{ path: "email", message }]);
      }
      const earlier = and(eq(invitations.workspaceId, workspaceId), eq(invitations.email, email));
      const [before] = await tx
        .select()
        .from(invitations)
        .where(and(earlier, gt(invitations.expiresAt, sql`now()`)));
      if (before && !mayManage(mine, before.role)) {
        throw new Failure("not_allowed", "An owner has already invited this person as an admin.");
      }
      await takeOrFail(
        tx,
        "invitationsByPerson",
        actor.userId,
        "You have sent many invitations today. Try again tomorrow.",
      );
      await tx.delete(invitations).where(earlier);
      const [row] = await tx
        .insert(invitations)
        .values({
          id: newId("inv"),
          workspaceId,
          email,
          role,
          isQa,
          invitedBy: actor.userId,
          expiresAt: new Date(Date.now() + INVITATION_DAYS * 24 * 60 * 60 * 1000),
        })
        .returning();
      const [person] = await tx
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, actor.userId));
      return { invitation: row!, inviter: person!.email };
    });

    // Sent after the transaction, so that a slow mail server holds no lock. An
    // invitation without an email still works, because it waits behind the sign-in.
    const mayMail =
      (await take(db, "invitationsToAddress", email)) &&
      (await takeMail(db, config.MAIL_PER_DAY, "other"));
    const sent =
      mayMail &&
      // No names in here: anyone can choose theirs, and this goes to strangers.
      (await sendMail({
        to: email,
        subject: "You are invited to a workspace on usetarsee",
        text: `${inviter} invites you to work together on usetarsee, where teams report bugs and confirm fixes.\n\nSign in with this email address (${email}) to accept or decline:\n${config.PUBLIC_URL}/invitations\n\nThe invitation works for ${INVITATION_DAYS} days. If you do not know the sender, you can ignore this email.\n`,
      }).then(
        () => true,
        (error: Error) => {
          const level = isRefusedAddress(error.message) ? "warn" : "error";
          log({ level, what: "invitation-mail", message: error.message });
          return false;
        },
      ));
    return c.json({ ...showInvitation(invitation), email_sent: sent }, 201);
  });

  app.openapi(routes.revokeInvitation, async (c) => {
    const { workspaceId, invitationId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    await run(async (tx) => {
      const mine = await enterWorkspace(tx, workspaceId, actor);
      if (mine.role === "member") {
        throw new Failure("not_allowed", "Only an owner or admin can revoke an invitation.");
      }
      const gone = await tx
        .delete(invitations)
        .where(
          and(
            eq(invitations.id, invitationId),
            eq(invitations.workspaceId, workspaceId),
            or(eq(invitations.role, "member"), sql`${mine.role === "owner"}`),
          ),
        )
        .returning({ id: invitations.id });
      if (gone.length === 0) throw notFound("invitation");
    });
    return c.json({ revoked: true as const }, 200);
  });

  app.openapi(routes.listReceivedInvitations, async (c) => {
    const { run } = await enter(c, db, "person");
    const { rows } = await run((tx) =>
      tx.execute<{
        id: string;
        role: "admin" | "member";
        is_qa: boolean;
        expires_at: Date | string;
        workspace: string;
        inviter_name: string;
        inviter_email: string;
      }>(sql`select * from app.received_invitations()`),
    );
    const received = rows.map((row) => ({
      id: row.id,
      role: row.role,
      is_qa: row.is_qa,
      expires_at: new Date(row.expires_at).toISOString(),
      untrusted: {
        workspace: row.workspace,
        invited_by: { name: row.inviter_name, email: row.inviter_email },
      },
    }));
    return c.json({ invitations: received }, 200);
  });

  app.openapi(routes.acceptInvitation, async (c) => {
    const { invitationId } = c.req.valid("param");
    const { run } = await enter(c, db, "person");
    const { rows } = await run((tx) =>
      tx.execute<{ workspace: string | null }>(
        sql`select app.accept_invitation(${invitationId}) as workspace`,
      ),
    );
    const workspace = rows[0]?.workspace;
    if (!workspace) throw notFound("invitation");
    return c.json({ workspace_id: workspace }, 200);
  });

  app.openapi(routes.declineInvitation, async (c) => {
    const { invitationId } = c.req.valid("param");
    const { run } = await enter(c, db, "person");
    const { rows } = await run((tx) =>
      tx.execute<{ id: string | null }>(sql`select app.decline_invitation(${invitationId}) as id`),
    );
    if (!rows[0]?.id) throw notFound("invitation");
    return c.json({ declined: true as const }, 200);
  });
}
