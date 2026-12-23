import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import {
  accessTokenSchema,
  memberSchema,
  meSchema,
  projectSchema,
  tokenScopeSchema,
} from "./account.ts";
import {
  capturedText,
  captureSchema,
  logSchema,
  MAX_FILES,
  newFileSchema,
  requestSchema,
  stepSchema,
} from "./capture.ts";
import { errorSchema } from "./error.ts";
import {
  actionSchema,
  assetSchema,
  captureInfoSchema,
  captureRoleSchema,
  historyEntrySchema,
  reportSchema,
  reportSummarySchema,
} from "./report.ts";
import { reportStatusSchema } from "./status.ts";

export { API_PREFIX } from "./prefix.ts";

const json = <T extends z.ZodType>(schema: T) => ({ content: { "application/json": { schema } } });
const ok = <T extends z.ZodType>(schema: T) => ({ ...json(schema), description: "Done" });
const body = <T extends z.ZodType>(schema: T) => ({ ...json(schema), required: true });
const failed = { ...json(errorSchema), description: "Could not do it" };

const id = z.string().min(1).max(64);
const params = <T extends z.ZodRawShape>(shape: T) => z.object(shape);
type Security = Record<string, string[]>[];
const signedIn: Security = [{ session: [] }, { token: [] }];
const sessionOnly: Security = [{ session: [] }];

const page = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
const nextCursor = z
  .string()
  .nullable()
  .describe("Send it as `cursor` to read on. Null at the end");

export const getMeta = createRoute({
  operationId: "getMeta",
  method: "get",
  path: "/meta",
  summary: "Which versions this server understands",
  responses: {
    200: ok(
      z.object({
        version: z.string(),
        capture_schemas: z.array(z.string()),
        report_schemas: z.array(z.string()),
      }),
    ),
    default: failed,
  },
});

export const getMe = createRoute({
  operationId: "getMe",
  method: "get",
  path: "/me",
  summary: "Who is signed in, and which projects they can open",
  security: signedIn,
  responses: { 200: ok(meSchema), default: failed },
});

export const listMembers = createRoute({
  operationId: "listMembers",
  method: "get",
  path: "/workspaces/{workspaceId}/members",
  security: sessionOnly,
  request: { params: params({ workspaceId: id }) },
  responses: { 200: ok(z.object({ members: z.array(memberSchema) })), default: failed },
});

export const createProject = createRoute({
  operationId: "createProject",
  method: "post",
  path: "/workspaces/{workspaceId}/projects",
  security: sessionOnly,
  request: {
    params: params({ workspaceId: id }),
    body: body(z.object({ name: capturedText(100).pipe(z.string().trim().min(1)) })),
  },
  responses: { 201: ok(projectSchema), default: failed },
});

export const listTokens = createRoute({
  operationId: "listTokens",
  method: "get",
  path: "/projects/{projectId}/tokens",
  summary: "Your own tokens for this project",
  security: sessionOnly,
  request: { params: params({ projectId: id }) },
  responses: { 200: ok(z.object({ tokens: z.array(accessTokenSchema) })), default: failed },
});

export const createToken = createRoute({
  operationId: "createToken",
  method: "post",
  path: "/projects/{projectId}/tokens",
  summary: "Make a token for the CLI or the extension",
  security: sessionOnly,
  request: {
    params: params({ projectId: id }),
    body: body(
      z.object({
        name: capturedText(100).pipe(z.string().trim().min(1)),
        scopes: z.array(tokenScopeSchema).min(1).max(3),
        expires_in_days: z.int().min(1).max(365).default(90),
      }),
    ),
  },
  responses: {
    201: ok(
      z.object({
        token: accessTokenSchema,
        secret: z.string().describe("Shown once. Only its hash is stored"),
      }),
    ),
    default: failed,
  },
});

export const revokeToken = createRoute({
  operationId: "revokeToken",
  method: "delete",
  path: "/projects/{projectId}/tokens/{tokenId}",
  security: sessionOnly,
  request: { params: params({ projectId: id, tokenId: id }) },
  responses: { 200: ok(z.object({ revoked: z.literal(true) })), default: failed },
});

const upload = z
  .object({
    asset_id: z.string(),
    kind: z.enum(["screenshot", "video"]),
    method: z.literal("PUT"),
    url: z.string().describe("Signed. Works for a short time and for this file only"),
    headers: z.record(z.string(), z.string()),
  })
  .meta({ id: "Upload" });

export const createReport = createRoute({
  operationId: "createReport",
  method: "post",
  path: "/projects/{projectId}/reports",
  summary: "Send a capture as a new report",
  description:
    "Files come back as signed uploads, in the order of `capture.assets`. Send each file, then call completeAsset. Repeating the request with the same `client_id` returns the same report.",
  security: signedIn,
  request: {
    params: params({ projectId: id }),
    body: body(
      z.object({
        title: capturedText(200).pipe(z.string().trim().min(1)),
        expected: capturedText(1000).pipe(z.string().trim().min(1)),
        actual: capturedText(1000).pipe(z.string().trim().min(1)),
        follows: id.optional().describe("An earlier report whose fix may have caused this bug"),
        capture: captureSchema,
      }),
    ),
  },
  responses: {
    201: ok(
      z.object({ report: reportSummarySchema, capture_id: z.string(), uploads: z.array(upload) }),
    ),
    default: failed,
  },
});

export const listReports = createRoute({
  operationId: "listReports",
  method: "get",
  path: "/projects/{projectId}/reports",
  summary: "Newest first",
  security: signedIn,
  request: {
    params: params({ projectId: id }),
    query: page.extend({ status: reportStatusSchema.optional() }),
  },
  responses: {
    200: ok(z.object({ reports: z.array(reportSummarySchema), next_cursor: nextCursor })),
    default: failed,
  },
});

export const getReport = createRoute({
  operationId: "getReport",
  method: "get",
  path: "/reports/{reportId}",
  summary: "One report, small enough for a first look",
  security: signedIn,
  request: {
    params: params({ reportId: id }),
    query: z.object({
      capture_id: id
        .optional()
        .describe("Another capture of the same report. Default: the original"),
    }),
  },
  responses: { 200: ok(reportSchema), default: failed },
});

const section = <N extends string, T extends z.ZodType>(name: N, operationId: string, entry: T) =>
  createRoute({
    operationId,
    method: "get",
    path: `/captures/{captureId}/${name}` as const,
    summary: `All ${name} of one capture, a page at a time`,
    security: signedIn,
    request: { params: params({ captureId: id }), query: page },
    responses: {
      200: ok(
        z.object({
          recorded: z.boolean().describe("false: we did not look, so the empty list says nothing"),
          total: z.int(),
          next_cursor: nextCursor,
          untrusted: z.object({ entries: z.array(entry) }),
        }),
      ),
      default: failed,
    },
  });

export const listSteps = section("steps", "listSteps", stepSchema);
export const listNetwork = section("network", "listNetwork", requestSchema);
export const listLogs = section("logs", "listLogs", logSchema);

export const addCapture = createRoute({
  operationId: "addCapture",
  method: "post",
  path: "/reports/{reportId}/captures",
  summary: "Add a capture from before or after a fix, or QA's proof that it still breaks",
  security: signedIn,
  request: {
    params: params({ reportId: id }),
    body: body(z.object({ role: captureRoleSchema.exclude(["original"]), capture: captureSchema })),
  },
  responses: {
    201: ok(z.object({ capture: captureInfoSchema, uploads: z.array(upload) })),
    default: failed,
  },
});

export const addFiles = createRoute({
  operationId: "addFiles",
  method: "post",
  path: "/reports/{reportId}/files",
  summary: "Attach images or videos that stand in for a capture in a handover",
  security: signedIn,
  request: {
    params: params({ reportId: id }),
    body: body(z.object({ files: z.array(newFileSchema).min(1).max(MAX_FILES) })),
  },
  responses: {
    201: ok(z.object({ files: z.array(assetSchema), uploads: z.array(upload) })),
    default: failed,
  },
});

export const completeAsset = createRoute({
  operationId: "completeAsset",
  method: "post",
  path: "/assets/{assetId}/complete",
  summary: "Say that a file is uploaded, so that the server can check it",
  security: signedIn,
  request: { params: params({ assetId: id }) },
  responses: { 200: ok(assetSchema), default: failed },
});

export const getAssetLink = createRoute({
  operationId: "getAssetLink",
  method: "get",
  path: "/assets/{assetId}/link",
  summary: "A short-lived link to a screenshot or video",
  security: signedIn,
  request: { params: params({ assetId: id }) },
  responses: {
    200: ok(z.object({ url: z.string(), expires_at: z.iso.datetime() })),
    default: failed,
  },
});

export const actOnReport = createRoute({
  operationId: "actOnReport",
  method: "post",
  path: "/reports/{reportId}/actions",
  summary: "Move a report on, such as accept, hand over or confirm",
  security: signedIn,
  request: { params: params({ reportId: id }), body: body(actionSchema) },
  responses: { 200: ok(reportSummarySchema), default: failed },
});

export const getHistory = createRoute({
  operationId: "getHistory",
  method: "get",
  path: "/reports/{reportId}/history",
  summary: "Oldest first",
  security: signedIn,
  request: { params: params({ reportId: id }) },
  responses: { 200: ok(z.object({ entries: z.array(historyEntrySchema) })), default: failed },
});

export const routes = {
  getMeta,
  getMe,
  listMembers,
  createProject,
  listTokens,
  createToken,
  revokeToken,
  createReport,
  listReports,
  getReport,
  listSteps,
  listNetwork,
  listLogs,
  addCapture,
  addFiles,
  completeAsset,
  getAssetLink,
  actOnReport,
  getHistory,
};
