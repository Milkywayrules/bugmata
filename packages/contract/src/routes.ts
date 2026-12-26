import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import {
  accessTokenSchema,
  connectionAnswerSchema,
  connectionCodeSchema,
  invitationSchema,
  invitedRoleSchema,
  memberSchema,
  meSchema,
  nameSchema,
  projectSchema,
  receivedInvitationSchema,
  seenTourSchema,
  tokenScopeSchema,
  tourNameSchema,
  tourSchema,
  workspaceRoleSchema,
} from "./account.ts";
import {
  captureSchema,
  logSchema,
  newFileSchema,
  requestSchema,
  stepSchema,
  writtenText,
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
import {
  MAX_CURSOR,
  MAX_EMAIL,
  MAX_FILES,
  MAX_ID,
  MAX_NOTE,
  MAX_PAGE,
  MAX_TITLE,
  MAX_TOKEN_DAYS,
  TOKEN_DAYS,
} from "./rules.ts";
import { reportStatusSchema } from "./status.ts";

export { API_PREFIX } from "./prefix.ts";

const json = <T extends z.ZodType>(schema: T) => ({ content: { "application/json": { schema } } });
const ok = <T extends z.ZodType>(schema: T) => ({ ...json(schema), description: "Done" });
const body = <T extends z.ZodType>(schema: T) => ({ ...json(schema), required: true });
const failed = { ...json(errorSchema), description: "Could not do it" };

const id = z.string().min(1).max(MAX_ID);
const params = <T extends z.ZodRawShape>(shape: T) => z.object(shape);
type Security = Record<string, string[]>[];
const signedIn: Security = [{ session: [] }, { token: [] }];
const sessionOnly: Security = [{ session: [] }];
const tokenOnly: Security = [{ token: [] }];

const page = z.object({
  cursor: z.string().max(MAX_CURSOR).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(50),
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

export const saveTour = createRoute({
  operationId: "saveTour",
  method: "put",
  path: "/me/tours/{tourId}",
  summary: "Remember that this person completed or skipped a tour",
  description:
    "Safe to repeat. A completed tour stays completed when the same version is skipped later, and an older version changes nothing. The answer is what the server remembers now.",
  security: sessionOnly,
  request: { params: z.object({ tourId: tourNameSchema }), body: body(seenTourSchema) },
  responses: { 200: ok(tourSchema), default: failed },
});

export const listMembers = createRoute({
  operationId: "listMembers",
  method: "get",
  path: "/workspaces/{workspaceId}/members",
  security: sessionOnly,
  request: { params: params({ workspaceId: id }) },
  responses: { 200: ok(z.object({ members: z.array(memberSchema) })), default: failed },
});

export const updateMember = createRoute({
  operationId: "updateMember",
  method: "patch",
  path: "/workspaces/{workspaceId}/members/{memberId}",
  summary: "Change a member's role or QA right",
  description:
    "Owners change everyone. Admins change only members, and cannot make them admin or owner. A workspace always keeps an owner.",
  security: sessionOnly,
  request: {
    params: params({ workspaceId: id, memberId: id }),
    body: body(
      z
        .object({ role: workspaceRoleSchema.optional(), is_qa: z.boolean().optional() })
        .refine((change) => change.role !== undefined || change.is_qa !== undefined, {
          message: "Say what to change",
        }),
    ),
  },
  responses: { 200: ok(memberSchema), default: failed },
});

export const removeMember = createRoute({
  operationId: "removeMember",
  method: "delete",
  path: "/workspaces/{workspaceId}/members/{memberId}",
  summary: "Remove a member, or leave with your own id. Their tokens stop working",
  security: sessionOnly,
  request: { params: params({ workspaceId: id, memberId: id }) },
  responses: { 200: ok(z.object({ removed: z.literal(true) })), default: failed },
});

export const renameWorkspace = createRoute({
  operationId: "renameWorkspace",
  method: "patch",
  path: "/workspaces/{workspaceId}",
  summary: "Rename a workspace, as its owner or admin",
  security: sessionOnly,
  request: { params: params({ workspaceId: id }), body: body(z.object({ name: nameSchema })) },
  responses: { 200: ok(z.object({ id: z.string(), name: z.string() })), default: failed },
});

export const listInvitations = createRoute({
  operationId: "listInvitations",
  method: "get",
  path: "/workspaces/{workspaceId}/invitations",
  summary: "Invitations that nobody has answered yet, for owners and admins",
  security: sessionOnly,
  request: { params: params({ workspaceId: id }) },
  responses: { 200: ok(z.object({ invitations: z.array(invitationSchema) })), default: failed },
});

export const createInvitation = createRoute({
  operationId: "createInvitation",
  method: "post",
  path: "/workspaces/{workspaceId}/invitations",
  summary: "Invite someone by email",
  description:
    "A new member sees every project of the workspace, so show that list first. Inviting the same address again replaces the earlier invitation. Only an owner can invite an admin.",
  security: sessionOnly,
  request: {
    params: params({ workspaceId: id }),
    body: body(
      z.object({
        email: z.string().trim().toLowerCase().max(MAX_EMAIL).pipe(z.email()),
        role: invitedRoleSchema.default("member"),
        is_qa: z.boolean().default(false),
      }),
    ),
  },
  responses: {
    201: ok(
      invitationSchema.extend({
        email_sent: z
          .boolean()
          .describe("False when no email could go out. The invitation works anyway, so tell them"),
      }),
    ),
    default: failed,
  },
});

export const revokeInvitation = createRoute({
  operationId: "revokeInvitation",
  method: "delete",
  path: "/workspaces/{workspaceId}/invitations/{invitationId}",
  security: sessionOnly,
  request: { params: params({ workspaceId: id, invitationId: id }) },
  responses: { 200: ok(z.object({ revoked: z.literal(true) })), default: failed },
});

export const listReceivedInvitations = createRoute({
  operationId: "listReceivedInvitations",
  method: "get",
  path: "/invitations",
  summary: "Invitations sent to the email address of the person who is signed in",
  security: sessionOnly,
  responses: {
    200: ok(z.object({ invitations: z.array(receivedInvitationSchema) })),
    default: failed,
  },
});

export const acceptInvitation = createRoute({
  operationId: "acceptInvitation",
  method: "post",
  path: "/invitations/{invitationId}/accept",
  security: sessionOnly,
  request: { params: params({ invitationId: id }) },
  responses: { 200: ok(z.object({ workspace_id: z.string() })), default: failed },
});

export const declineInvitation = createRoute({
  operationId: "declineInvitation",
  method: "post",
  path: "/invitations/{invitationId}/decline",
  security: sessionOnly,
  request: { params: params({ invitationId: id }) },
  responses: { 200: ok(z.object({ declined: z.literal(true) })), default: failed },
});

export const createProject = createRoute({
  operationId: "createProject",
  method: "post",
  path: "/workspaces/{workspaceId}/projects",
  security: sessionOnly,
  request: {
    params: params({ workspaceId: id }),
    body: body(z.object({ name: nameSchema })),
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

const newToken = z.object({
  token: accessTokenSchema,
  secret: z.string().describe("Shown once. Only its hash is stored"),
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
        name: nameSchema,
        scopes: z.array(tokenScopeSchema).min(1).max(3),
        expires_in_days: z.int().min(1).max(MAX_TOKEN_DAYS).default(TOKEN_DAYS),
      }),
    ),
  },
  responses: {
    201: ok(newToken),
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

export const answerConnection = createRoute({
  operationId: "answerConnection",
  method: "post",
  path: "/connections",
  summary: "Let the CLI or the extension in, or refuse",
  description:
    "For the page /connect only, after a person pressed a button. Send the browser to `redirect_to`.",
  security: sessionOnly,
  request: { body: body(connectionAnswerSchema) },
  responses: { 200: ok(z.object({ redirect_to: z.string() })), default: failed },
});

export const finishConnection = createRoute({
  operationId: "finishConnection",
  method: "post",
  path: "/connections/token",
  summary: "Trade the code from the browser for a project token",
  description: "A code lasts two minutes and is used up by the first try, right or wrong.",
  request: { body: body(connectionCodeSchema) },
  responses: { 201: ok(newToken.extend({ project: projectSchema })), default: failed },
});

export const revokeThisToken = createRoute({
  operationId: "revokeThisToken",
  method: "delete",
  path: "/token",
  summary: "Sign out: the token that sends this stops working",
  security: tokenOnly,
  responses: { 200: ok(z.object({ revoked: z.literal(true) })), default: failed },
});

const upload = z
  .object({
    asset_id: z.string(),
    index: z.int().describe("Place of this file in the list that you sent, starting at 0"),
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
    "Files come back as signed uploads. Send each file, then call completeAsset. Repeating the request with the same `client_id` returns the same report, with uploads for the files that are still missing. An upload that answers 412 has already arrived.",
  security: signedIn,
  request: {
    params: params({ projectId: id }),
    body: body(
      z.object({
        title: writtenText(MAX_TITLE),
        expected: writtenText(MAX_NOTE),
        actual: writtenText(MAX_NOTE),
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

export const deleteReport = createRoute({
  operationId: "deleteReport",
  method: "delete",
  path: "/reports/{reportId}",
  summary: "Delete a report with its captures, files and history. This cannot be undone",
  description:
    "For the person who reported it, and for owners and admins. The report is gone at once, and its files within two hours. A link to a file that someone already opened works for up to five minutes more.",
  security: sessionOnly,
  request: { params: params({ reportId: id }) },
  responses: { 200: ok(z.object({ deleted: z.literal(true) })), default: failed },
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
  saveTour,
  listMembers,
  updateMember,
  removeMember,
  renameWorkspace,
  listInvitations,
  createInvitation,
  revokeInvitation,
  listReceivedInvitations,
  acceptInvitation,
  declineInvitation,
  createProject,
  listTokens,
  createToken,
  revokeToken,
  answerConnection,
  finishConnection,
  revokeThisToken,
  createReport,
  listReports,
  getReport,
  deleteReport,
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
