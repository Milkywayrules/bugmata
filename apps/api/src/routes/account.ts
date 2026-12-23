import type { OpenAPIHono } from "@hono/zod-openapi";
import { CAPTURE_SCHEMA, REPORT_SCHEMA } from "@usetarsee/contract";
import { routes } from "@usetarsee/contract/routes";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import packageJson from "../../package.json" with { type: "json" };
import { type AppEnv, enter, hashSecret, newSecret } from "../actor.ts";
import { accessTokens, memberships, projects, users, workspaces } from "../db/schema.ts";
import { Failure, notFound } from "../failure.ts";
import { newId } from "../id.ts";
import type { Services } from "../services.ts";

type ProjectRow = typeof projects.$inferSelect;
const showProject = (project: ProjectRow) => ({
  id: project.id,
  workspace_id: project.workspaceId,
  name: project.name,
  created_at: project.createdAt.toISOString(),
});

type TokenRow = typeof accessTokens.$inferSelect;
const showToken = (token: TokenRow) => ({
  id: token.id,
  name: token.name,
  scopes: token.scopes,
  created_at: token.createdAt.toISOString(),
  expires_at: token.expiresAt.toISOString(),
  last_used_at: token.lastUsedAt?.toISOString() ?? null,
});

const ownTokens = (projectId: string, userId: string) =>
  and(
    eq(accessTokens.projectId, projectId),
    eq(accessTokens.userId, userId),
    isNull(accessTokens.revokedAt),
  );

export function accountRoutes(app: OpenAPIHono<AppEnv>, { db }: Services): void {
  app.openapi(routes.getMeta, (c) =>
    c.json(
      {
        version: packageJson.version,
        capture_schemas: [CAPTURE_SCHEMA],
        report_schemas: [REPORT_SCHEMA],
      },
      200,
    ),
  );

  app.openapi(routes.getMe, async (c) => {
    const { actor, run } = await enter(c, db, ["reports:read", "reports:create", "reports:work"]);
    const answer = await run(async (tx) => {
      const [person] = await tx.select().from(users).where(eq(users.id, actor.userId));
      const mine = await tx
        .select({ workspace: workspaces, role: memberships.role, isQa: memberships.isQa })
        .from(memberships)
        .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
        .where(eq(memberships.userId, actor.userId))
        .orderBy(asc(workspaces.createdAt));
      const open = await tx.select().from(projects).orderBy(asc(projects.createdAt));
      if (!person) throw new Failure("not_signed_in", "Sign in again.");
      return { person, mine, open };
    });
    return c.json(
      {
        person: { id: answer.person.id, name: answer.person.name, email: answer.person.email },
        via_token: actor.token
          ? { project_id: actor.token.projectId, scopes: actor.token.scopes }
          : null,
        workspaces: answer.mine
          .map(({ workspace, role, isQa }) => ({
            id: workspace.id,
            name: workspace.name,
            role,
            is_qa: isQa,
            projects: answer.open
              .filter((project) => project.workspaceId === workspace.id)
              .map(showProject),
          }))
          // A token knows one project, so it should not list other workspaces.
          .filter((workspace) => !actor.token || workspace.projects.length > 0),
      },
      200,
    );
  });

  app.openapi(routes.listMembers, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { run } = await enter(c, db, "person");
    const members = await run((tx) =>
      tx
        .select({
          id: users.id,
          name: users.name,
          role: memberships.role,
          is_qa: memberships.isQa,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.workspaceId, workspaceId))
        .orderBy(asc(memberships.createdAt)),
    );
    if (members.length === 0) throw notFound("workspace");
    return c.json({ members }, 200);
  });

  app.openapi(routes.createProject, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { name } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    const project = await run(async (tx) => {
      const [mine] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, actor.userId)));
      if (!mine) throw notFound("workspace");
      if (mine.role === "member") {
        throw new Failure("not_allowed", "Only an owner or admin can add a project.");
      }
      const [row] = await tx
        .insert(projects)
        .values({ id: newId("prj"), workspaceId, name })
        .returning();
      return row!;
    });
    return c.json(showProject(project), 201);
  });

  app.openapi(routes.listTokens, async (c) => {
    const { projectId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    const tokens = await run((tx) =>
      tx
        .select()
        .from(accessTokens)
        .where(ownTokens(projectId, actor.userId))
        .orderBy(desc(accessTokens.createdAt)),
    );
    return c.json({ tokens: tokens.map(showToken) }, 200);
  });

  app.openapi(routes.createToken, async (c) => {
    const { projectId } = c.req.valid("param");
    const { name, scopes, expires_in_days } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    const secret = newSecret();
    const token = await run(async (tx) => {
      const [project] = await tx.select().from(projects).where(eq(projects.id, projectId));
      if (!project) throw notFound("project");
      const [row] = await tx
        .insert(accessTokens)
        .values({
          id: newId("tok"),
          workspaceId: project.workspaceId,
          projectId,
          userId: actor.userId,
          name,
          scopes: [...new Set(scopes)],
          secretHash: hashSecret(secret),
          expiresAt: new Date(Date.now() + expires_in_days * 24 * 60 * 60 * 1000),
        })
        .returning();
      return row!;
    });
    return c.json({ token: showToken(token), secret }, 201);
  });

  app.openapi(routes.revokeToken, async (c) => {
    const { projectId, tokenId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    const revoked = await run((tx) =>
      tx
        .update(accessTokens)
        .set({ revokedAt: new Date() })
        .where(and(ownTokens(projectId, actor.userId), eq(accessTokens.id, tokenId)))
        .returning({ id: accessTokens.id }),
    );
    if (revoked.length === 0) throw notFound("token");
    return c.json({ revoked: true as const }, 200);
  });
}
