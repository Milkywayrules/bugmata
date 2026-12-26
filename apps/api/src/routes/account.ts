import type { OpenAPIHono } from "@hono/zod-openapi";
import { CAPTURE_SCHEMA, REPORT_SCHEMA, type Tour } from "@bugmata/contract";
import { routes } from "@bugmata/contract/routes";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import packageJson from "../../package.json" with { type: "json" };
import { type AppEnv, enter } from "../actor.ts";
import { accessTokens, memberships, projects, tours, users, workspaces } from "../db/schema.ts";
import { Failure, notFound } from "../failure.ts";
import { newId } from "../id.ts";
import type { Services } from "../services.ts";
import { makeToken, showToken } from "../tokens.ts";

type ProjectRow = typeof projects.$inferSelect;
export const showProject = (project: ProjectRow) => ({
  id: project.id,
  workspace_id: project.workspaceId,
  name: project.name,
  created_at: project.createdAt.toISOString(),
});

// Far more than the app has. Without an end, one person could fill the table.
const MOST_TOURS = 50;
const showTour = (tour: typeof tours.$inferSelect): Tour => ({
  id: tour.id,
  version: tour.version,
  outcome: tour.outcome,
  last_step: tour.lastStep,
  at: tour.at.toISOString(),
});

const ownTokens = (projectId: string, userId: string) =>
  and(
    eq(accessTokens.projectId, projectId),
    eq(accessTokens.userId, userId),
    isNull(accessTokens.revokedAt),
  );

export function accountRoutes(app: OpenAPIHono<AppEnv>, { config, db }: Services): void {
  app.openapi(routes.getMeta, (c) =>
    c.json(
      {
        // The commit is public like the code, and tells an old server from a new one.
        version: `${packageJson.version}+${config.APP_COMMIT}`,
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
      const seen = await tx.select().from(tours).orderBy(asc(tours.id));
      return { person, mine, open, seen };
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
        tours: answer.seen.map(showTour),
      },
      200,
    );
  });

  app.openapi(routes.saveTour, async (c) => {
    const { tourId } = c.req.valid("param");
    const { version, outcome, last_step } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "person");
    const tour = await run(async (tx) => {
      const before = await tx.select().from(tours);
      if (before.length >= MOST_TOURS && !before.some(({ id }) => id === tourId)) {
        throw new Failure("invalid_request", "These are too many tours.");
      }
      const seen = { version, outcome, lastStep: last_step, at: new Date() };
      await tx
        .insert(tours)
        .values({ id: tourId, userId: actor.userId, ...seen })
        .onConflictDoUpdate({
          target: [tours.userId, tours.id],
          set: seen,
          // An old tab must not undo what a newer one saved.
          setWhere: sql`${tours.version} < excluded.version
            or (${tours.version} = excluded.version and ${tours.outcome} = 'skipped')`,
        });
      const [saved] = await tx.select().from(tours).where(eq(tours.id, tourId));
      return saved!;
    });
    return c.json(showTour(tour), 200);
  });

  app.openapi(routes.listMembers, async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, "person");
    const members = await run((tx) =>
      tx
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: memberships.role,
          is_qa: memberships.isQa,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.workspaceId, workspaceId))
        .orderBy(asc(memberships.createdAt)),
    );
    const mine = members.find(({ id }) => id === actor.userId);
    if (!mine) throw notFound("workspace");
    // Anyone can choose any name, so whoever gives roles has to see the address.
    const mayManage = mine.role !== "member";
    return c.json(
      { members: members.map((each) => ({ ...each, email: mayManage ? each.email : null })) },
      200,
    );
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
    const { token, secret } = await run((tx) =>
      makeToken(tx, { userId: actor.userId, projectId, name, scopes, days: expires_in_days }),
    );
    return c.json({ token, secret }, 201);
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
