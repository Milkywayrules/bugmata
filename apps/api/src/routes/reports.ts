import type { OpenAPIHono } from "@hono/zod-openapi";
import { mediaTypeOf, QA_ONLY_ACTIONS } from "@usetarsee/contract";
import { routes } from "@usetarsee/contract/routes";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import { type AppEnv, enter, type Session } from "../actor.ts";
import { readCursor } from "../cursor.ts";
import { assets, captures, events, projects, reports } from "../db/schema.ts";
import { Failure, notFound } from "../failure.ts";
import { newId } from "../id.ts";
import { takeOrFail } from "../limits.ts";
import { act } from "../reports/act.ts";
import {
  findReport,
  roleOn,
  showAsset,
  showCapture,
  showReport,
  showSummaries,
  size,
  slice,
} from "../reports/show.ts";
import { signUploads, storeCapture, storeFiles, writeEvent } from "../reports/store.ts";
import type { Services } from "../services.ts";

const TOO_MANY_ADDED = "You have added many captures and files today. Try again tomorrow.";

const readList = async <T>(
  { run }: Session,
  name: "steps" | "network" | "logs",
  captureId: string,
  query: { cursor?: string; limit: number },
) => {
  const from = readCursor(query.cursor) ?? 0;
  const column = captures[name];
  const [row] = await run((tx) =>
    tx
      .select({ total: size(column), entries: slice<T>(column, from, query.limit) })
      .from(captures)
      .where(eq(captures.id, captureId)),
  );
  if (!row) throw notFound("capture");
  const end = from + query.limit;
  return {
    recorded: row.total !== null,
    total: row.total ?? 0,
    next_cursor: end < (row.total ?? 0) ? String(end) : null,
    untrusted: { entries: row.entries ?? [] },
  };
};
type Entry<K extends "steps" | "network" | "logs"> = NonNullable<
  (typeof captures.$inferSelect)[K]
>[number];

export function reportRoutes(app: OpenAPIHono<AppEnv>, { db, storage }: Services): void {
  app.openapi(routes.createReport, async (c) => {
    const { projectId } = c.req.valid("param");
    const { title, expected, actual, follows, capture } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "reports:create");

    const stored = await run(async (tx) => {
      // The counter locks the project row, so repeats of one request wait here.
      const [project] = await tx
        .update(projects)
        .set({ lastReportNumber: sql`${projects.lastReportNumber} + 1` })
        .where(eq(projects.id, projectId))
        .returning();
      if (!project) throw notFound("project");

      const [before] = await tx
        .select({ id: captures.id, reportId: captures.reportId, role: captures.role })
        .from(captures)
        .where(
          and(
            eq(captures.projectId, projectId),
            eq(captures.userId, actor.userId),
            eq(captures.clientId, capture.client_id),
          ),
        );
      if (before) {
        if (before.role !== "original") {
          throw new Failure("invalid_request", "This capture already belongs to another report.");
        }
        await tx
          .update(projects)
          .set({ lastReportNumber: project.lastReportNumber - 1 })
          .where(eq(projects.id, projectId));
        const report = await findReport(tx, before.reportId);
        const files = await tx
          .select()
          .from(assets)
          .where(eq(assets.captureId, before.id))
          .orderBy(asc(assets.position));
        const [summary] = await showSummaries(tx, [report]);
        return { summary: summary!, captureId: before.id, files };
      }

      if (follows) await findReport(tx, follows);
      await takeOrFail(
        tx,
        "reportsByPerson",
        actor.userId,
        "You have sent many reports today. Try again tomorrow.",
      );
      const [report] = await tx
        .insert(reports)
        .values({
          id: newId("rep"),
          workspaceId: project.workspaceId,
          projectId,
          number: project.lastReportNumber,
          title,
          expected,
          actual,
          follows,
          reporterId: actor.userId,
        })
        .returning();
      const { capture: row, files } = await storeCapture(tx, actor, report!, "original", capture);
      await writeEvent(tx, actor, report!, { what: "created", toStatus: "open" });
      const [summary] = await showSummaries(tx, [report!]);
      return { summary: summary!, captureId: row.id, files };
    });

    const uploads = await signUploads(storage, stored.files);
    return c.json({ report: stored.summary, capture_id: stored.captureId, uploads }, 201);
  });

  app.openapi(routes.listReports, async (c) => {
    const { projectId } = c.req.valid("param");
    const { status, limit, cursor } = c.req.valid("query");
    const after = readCursor(cursor);
    const { run } = await enter(c, db, "reports:read");
    const answer = await run(async (tx) => {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(eq(projects.id, projectId));
      if (!project) throw notFound("project");
      const rows = await tx
        .select()
        .from(reports)
        .where(
          and(
            eq(reports.projectId, projectId),
            status && eq(reports.status, status),
            after === undefined ? undefined : lt(reports.number, after),
          ),
        )
        .orderBy(desc(reports.number))
        .limit(limit + 1);
      const page = rows.slice(0, limit);
      return {
        reports: await showSummaries(tx, page),
        next_cursor: rows.length > limit ? String(page.at(-1)!.number) : null,
      };
    });
    return c.json(answer, 200);
  });

  app.openapi(routes.getReport, async (c) => {
    const { reportId } = c.req.valid("param");
    const { capture_id } = c.req.valid("query");
    const { actor, run } = await enter(c, db, "reports:read");
    return c.json(await run((tx) => showReport(tx, actor, reportId, capture_id)), 200);
  });

  app.openapi(routes.deleteReport, async (c) => {
    const { reportId } = c.req.valid("param");
    const { run } = await enter(c, db, "person");
    await run(async (tx) => {
      await findReport(tx, reportId, true);
      const { rows } = await tx.execute<{ id: string | null }>(
        sql`select app.delete_report(${reportId}) as id`,
      );
      if (!rows[0]?.id) {
        throw new Failure(
          "not_allowed",
          "Only the person who reported it, or an owner or admin, can delete a report.",
        );
      }
    });
    return c.json({ deleted: true as const }, 200);
  });

  app.openapi(routes.listSteps, async (c) => {
    const session = await enter(c, db, "reports:read");
    const { captureId } = c.req.valid("param");
    return c.json(
      await readList<Entry<"steps">>(session, "steps", captureId, c.req.valid("query")),
      200,
    );
  });
  app.openapi(routes.listNetwork, async (c) => {
    const session = await enter(c, db, "reports:read");
    const { captureId } = c.req.valid("param");
    return c.json(
      await readList<Entry<"network">>(session, "network", captureId, c.req.valid("query")),
      200,
    );
  });
  app.openapi(routes.listLogs, async (c) => {
    const session = await enter(c, db, "reports:read");
    const { captureId } = c.req.valid("param");
    return c.json(
      await readList<Entry<"logs">>(session, "logs", captureId, c.req.valid("query")),
      200,
    );
  });

  app.openapi(routes.addCapture, async (c) => {
    const { reportId } = c.req.valid("param");
    const { role, capture } = c.req.valid("json");
    const { actor, run } = await enter(c, db, ["reports:create", "reports:work"]);
    const stored = await run(async (tx) => {
      const report = await findReport(tx, reportId, true);
      // A recheck counts as QA's own words, so a fixer's token may not send one.
      const maySend = !actor.token || actor.token.scopes.includes("reports:create");
      if (role === "recheck" && !(maySend && (await roleOn(tx, actor, report)).isQa)) {
        throw new Failure("not_allowed", "Only a person with the QA role can add this capture.");
      }
      const [before] = await tx
        .select()
        .from(captures)
        .where(
          and(
            eq(captures.projectId, report.projectId),
            eq(captures.userId, actor.userId),
            eq(captures.clientId, capture.client_id),
          ),
        );
      if (before) {
        if (before.reportId !== reportId || before.role !== role) {
          throw new Failure("invalid_request", "This capture is already used somewhere else.");
        }
        const files = await tx
          .select()
          .from(assets)
          .where(eq(assets.captureId, before.id))
          .orderBy(asc(assets.position));
        return { capture: before, files };
      }
      await takeOrFail(tx, "addedCapturesByPerson", actor.userId, TOO_MANY_ADDED);
      const result = await storeCapture(tx, actor, report, role, capture);
      await writeEvent(tx, actor, report, {
        what: "captured",
        fromStatus: report.status,
        toStatus: report.status,
      });
      return result;
    });
    const uploads = await signUploads(storage, stored.files);
    return c.json({ capture: showCapture(stored.capture, stored.files), uploads }, 201);
  });

  app.openapi(routes.addFiles, async (c) => {
    const { reportId } = c.req.valid("param");
    const { files } = c.req.valid("json");
    const { actor, run } = await enter(c, db, "reports:work");
    const stored = await run(async (tx) => {
      const report = await findReport(tx, reportId, true);
      await takeOrFail(tx, "addedCapturesByPerson", actor.userId, TOO_MANY_ADDED);
      return storeFiles(tx, actor, report, files);
    });
    const uploads = await signUploads(storage, stored);
    return c.json({ files: stored.map(showAsset), uploads }, 201);
  });

  app.openapi(routes.completeAsset, async (c) => {
    const { assetId } = c.req.valid("param");
    const { actor, run } = await enter(c, db, ["reports:create", "reports:work"]);
    const mine = and(eq(assets.id, assetId), eq(assets.userId, actor.userId));
    // The row stays locked until the answer is written down. Otherwise a slow
    // check of a wrong file could delete the right one that came after it.
    const answer = await run(async (tx) => {
      const [asset] = await tx.select().from(assets).where(mine).for("update");
      if (!asset || asset.goneSince) throw notFound("file");
      if (asset.ready) return asset;
      const file = await storage.inspect(asset.storageKey);
      if (!file) {
        throw new Failure("upload_incomplete", "The file has not arrived yet. Send it again.");
      }
      if (file.bytes !== asset.bytes || mediaTypeOf(file.start) !== asset.mediaType) {
        await storage.remove(asset.storageKey);
        throw new Failure(
          "upload_incomplete",
          "The file has another size or type than announced. Send the right one.",
        );
      }
      await tx.update(assets).set({ ready: true }).where(mine);
      return { ...asset, ready: true };
    });
    return c.json(showAsset(answer), 200);
  });

  app.openapi(routes.getAssetLink, async (c) => {
    const { assetId } = c.req.valid("param");
    const { run } = await enter(c, db, "reports:read");
    const [asset] = await run((tx) => tx.select().from(assets).where(eq(assets.id, assetId)));
    if (!asset || asset.goneSince) throw notFound("file");
    if (!asset.ready) throw new Failure("upload_incomplete", "This file is still being uploaded.");
    const link = await storage.signLink(asset.storageKey, asset.mediaType);
    return c.json({ url: link.url, expires_at: link.expiresAt.toISOString() }, 200);
  });

  app.openapi(routes.actOnReport, async (c) => {
    const { reportId } = c.req.valid("param");
    const action = c.req.valid("json");
    const { actor, run } = await enter(c, db, "reports:work");
    const [summary] = await run(async (tx) =>
      showSummaries(tx, [await act(tx, actor, reportId, action)]),
    );
    return c.json(summary!, 200);
  });

  app.openapi(routes.getHistory, async (c) => {
    const { reportId } = c.req.valid("param");
    const { run } = await enter(c, db, "reports:read");
    const rows = await run(async (tx) => {
      await findReport(tx, reportId);
      return tx
        .select()
        .from(events)
        .where(eq(events.reportId, reportId))
        .orderBy(asc(events.at), asc(events.id));
    });
    const entries = rows.map((event) => ({
      id: event.id,
      at: event.at.toISOString(),
      by: event.userId,
      via_token: event.viaToken,
      from: event.fromStatus,
      to: event.toStatus,
      what: event.what,
      ...(event.attempt !== null && { attempt: event.attempt }),
      ...(event.what === "assign" && { member: event.memberId }),
      ...(event.closeReason !== null && { close_reason: event.closeReason }),
      untrusted: {
        ...(event.note !== null && {
          note: {
            source: QA_ONLY_ACTIONS.some((action) => action === event.what)
              ? ("qa" as const)
              : ("fixer" as const),
            text: event.note,
          },
        }),
      },
    }));
    return c.json({ entries }, 200);
  });
}
