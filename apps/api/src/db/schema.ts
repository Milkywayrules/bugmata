import type {
  ActionName,
  Capture,
  CaptureRole,
  CloseProposal,
  CloseReason,
  ConnectionClient,
  Handover,
  ReportStatus,
  TokenScope,
} from "@usetarsee/contract";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => moment("created_at").notNull().defaultNow();

// Sign-in. Better Auth owns these four tables and the rate limits.

export const users = pgTable("users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  createdAt: createdAt(),
  updatedAt: moment("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text().notNull().unique(),
    expiresAt: moment("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: moment("access_token_expires_at"),
    refreshTokenExpiresAt: moment("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: moment("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.identifier)],
);

export const rateLimits = pgTable("rate_limits", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// The product. Every table below has row security: see the *_access.sql migrations.

export const workspaces = pgTable("workspaces", {
  id: text().primaryKey(),
  name: text().notNull(),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: text().$type<"owner" | "admin" | "member">().notNull(),
    isQa: boolean("is_qa").notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    index().on(table.userId),
    check("memberships_role", sql`${table.role} in ('owner', 'admin', 'member')`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: text().primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text().notNull(),
    lastReportNumber: integer("last_report_number").notNull().default(0),
    keepDays: integer("keep_days").notNull().default(30),
    createdAt: createdAt(),
  },
  // The second key lets other tables prove that project and workspace match.
  (table) => [unique().on(table.id, table.workspaceId), index().on(table.workspaceId)],
);

const inProject = () => ({
  workspaceId: text("workspace_id").notNull(),
  projectId: text("project_id").notNull(),
});

const projectKey = (table: { projectId: never; workspaceId: never }) =>
  foreignKey({
    columns: [table.projectId, table.workspaceId],
    foreignColumns: [projects.id, projects.workspaceId],
  })
    .onDelete("cascade")
    .onUpdate("cascade");

export const accessTokens = pgTable(
  "access_tokens",
  {
    id: text().primaryKey(),
    ...inProject(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    name: text().notNull(),
    secretHash: text("secret_hash").notNull().unique(),
    scopes: text().array().$type<TokenScope[]>().notNull(),
    createdAt: createdAt(),
    expiresAt: moment("expires_at").notNull(),
    lastUsedAt: moment("last_used_at"),
    revokedAt: moment("revoked_at"),
  },
  (table) => [projectKey(table as never), index().on(table.projectId, table.userId)],
);

/** The latest tour of the app that a person completed or skipped. */
export const tours = pgTable(
  "tours",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: text().notNull(),
    version: integer().notNull(),
    outcome: text().$type<"completed" | "skipped">().notNull(),
    lastStep: text("last_step"),
    at: moment("at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.id] })],
);

export const invitations = pgTable(
  "invitations",
  {
    id: text().primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: text().notNull(),
    role: text().$type<"admin" | "member">().notNull(),
    isQa: boolean("is_qa").notNull(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    expiresAt: moment("expires_at").notNull(),
  },
  (table) => [
    unique().on(table.workspaceId, table.email),
    index().on(table.email),
    check("invitations_role", sql`${table.role} in ('admin', 'member')`),
    check("invitations_email", sql`${table.email} = lower(${table.email})`),
  ],
);

/** What a browser hands to the CLI or the extension, to trade for a token. */
export const connectionCodes = pgTable(
  "connection_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    ...inProject(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    client: text().$type<ConnectionClient>().notNull(),
    name: text().notNull(),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    expiresAt: moment("expires_at").notNull(),
  },
  (table) => [projectKey(table as never)],
);

/** How often something happened since `startedAt`. Only app.take changes it. */
export const counters = pgTable("counters", {
  key: text().primaryKey(),
  startedAt: moment("started_at").notNull(),
  count: integer().notNull(),
});

export const reports = pgTable(
  "reports",
  {
    id: text().primaryKey(),
    ...inProject(),
    number: integer().notNull(),
    status: text().$type<ReportStatus>().notNull().default("open"),
    title: text().notNull(),
    expected: text().notNull(),
    actual: text().notNull(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id),
    assigneeId: text("assignee_id").references(() => users.id),
    assigneeViaToken: boolean("assignee_via_token").notNull().default(false),
    previousFixerId: text("previous_fixer_id").references(() => users.id),
    stillBrokenCount: integer("still_broken_count").notNull().default(0),
    attemptAllowed: boolean("attempt_allowed").notNull().default(false),
    closeProposal: jsonb("close_proposal").$type<CloseProposal>(),
    closeReason: text("close_reason").$type<CloseReason>(),
    follows: text(),
    createdAt: createdAt(),
    updatedAt: moment("updated_at").notNull().defaultNow(),
    /** Hidden from everyone since then. The worker erases it a little later. */
    deletedAt: moment("deleted_at"),
  },
  (table) => [
    projectKey(table as never),
    unique().on(table.projectId, table.number),
    unique().on(table.id, table.projectId),
    index()
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`),
    check(
      "reports_status",
      sql`${table.status} in ('open', 'in_progress', 'fix_ready', 'confirmed', 'closed')`,
    ),
  ],
);

const inReport = () => ({ ...inProject(), reportId: text("report_id").notNull() });

const reportKeys = (table: { projectId: never; workspaceId: never; reportId: never }) => [
  projectKey(table),
  foreignKey({
    columns: [table.reportId, table.projectId],
    foreignColumns: [reports.id, reports.projectId],
  }).onDelete("cascade"),
];

export const captures = pgTable(
  "captures",
  {
    id: text().primaryKey(),
    ...inReport(),
    role: text().$type<CaptureRole>().notNull(),
    kind: text().$type<Capture["kind"]>().notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    clientId: uuid("client_id").notNull(),
    capturedAt: moment("captured_at").notNull(),
    durationMs: integer("duration_ms").notNull(),
    extensionVersion: text("extension_version").notNull(),
    page: jsonb().$type<Capture["page"]>().notNull(),
    environment: jsonb().$type<Capture["environment"]>().notNull(),
    notCaptured: jsonb("not_captured").$type<Capture["not_captured"]>().notNull(),
    redactions: jsonb().$type<Capture["redactions"]>().notNull(),
    removed: jsonb().$type<Capture["removed"]>().notNull(),
    // Null means that nobody looked, and an empty list that nothing happened.
    steps: jsonb().$type<Capture["steps"]>(),
    network: jsonb().$type<Capture["network"]>(),
    logs: jsonb().$type<Capture["logs"]>(),
    failedRequests: integer("failed_requests"),
    uncaughtErrors: integer("uncaught_errors"),
    createdAt: createdAt(),
  },
  (table) => [
    ...reportKeys(table as never),
    index().on(table.reportId),
    unique().on(table.projectId, table.userId, table.clientId),
  ],
);

export const assets = pgTable(
  "assets",
  {
    id: text().primaryKey(),
    ...inReport(),
    captureId: text("capture_id").references(() => captures.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    source: text().$type<"qa" | "fixer">().notNull(),
    kind: text().$type<"screenshot" | "video">().notNull(),
    mediaType: text("media_type").notNull(),
    bytes: integer().notNull(),
    ready: boolean().notNull().default(false),
    position: integer().notNull(),
    expiresAt: moment("expires_at").notNull(),
    goneSince: moment("gone_since"),
    goneWhy: text("gone_why").$type<"expired" | "never_arrived" | "deleted">(),
    startMs: integer("start_ms"),
    durationMs: integer("duration_ms"),
    storageKey: text("storage_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (table) => [
    ...reportKeys(table as never),
    index().on(table.reportId),
    index()
      .on(table.expiresAt)
      .where(sql`${table.goneSince} is null`),
  ],
);

export const attempts = pgTable(
  "attempts",
  {
    id: text().primaryKey(),
    ...inReport(),
    number: integer().notNull(),
    fixerId: text("fixer_id")
      .notNull()
      .references(() => users.id),
    viaToken: boolean("via_token").notNull(),
    handover: jsonb().$type<Handover>().notNull(),
    handedOverAt: moment("handed_over_at").notNull().defaultNow(),
    verdict: text().$type<"fixed" | "still_broken" | "cannot_check">(),
    verdictBy: text("verdict_by").references(() => users.id),
    verdictAt: moment("verdict_at"),
    verdictNote: text("verdict_note"),
    recheckCaptureId: text("recheck_capture_id"),
  },
  (table) => [...reportKeys(table as never), unique().on(table.reportId, table.number)],
);

export const events = pgTable(
  "events",
  {
    id: text().primaryKey(),
    ...inReport(),
    // The moment of the change. now() would be when its transaction began.
    at: moment("at")
      .notNull()
      .default(sql`clock_timestamp()`),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    viaToken: boolean("via_token").notNull(),
    what: text().$type<ActionName | "created" | "captured">().notNull(),
    fromStatus: text("from_status").$type<ReportStatus>(),
    toStatus: text("to_status").$type<ReportStatus>().notNull(),
    attempt: integer(),
    memberId: text("member_id").references(() => users.id),
    closeReason: text("close_reason").$type<CloseReason>(),
    note: text(),
  },
  (table) => [...reportKeys(table as never), index().on(table.reportId, table.at)],
);
