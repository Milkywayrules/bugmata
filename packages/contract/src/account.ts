import { z } from "zod";
import { writtenText } from "./capture.ts";
import { memberIdSchema } from "./report.ts";
import { MAX_ID, MAX_NAME } from "./rules.ts";

export const workspaceRoleSchema = z
  .enum(["owner", "admin", "member"])
  .meta({ id: "WorkspaceRole" });

/** Nobody is invited as an owner. An owner can make a member one afterwards. */
export const invitedRoleSchema = workspaceRoleSchema.exclude(["owner"]).meta({ id: "InvitedRole" });

/** One line that people type as a name. */
export const nameSchema = writtenText(MAX_NAME)
  .transform((text) => text.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1));

export const memberSchema = z
  .object({
    id: memberIdSchema,
    name: z.string().describe("Chosen by this person, so it proves nothing"),
    email: z
      .string()
      .nullable()
      .describe(
        "The address they sign in with. Only owners and admins get it, and others get null",
      ),
    role: workspaceRoleSchema,
    is_qa: z.boolean().describe("May confirm or reject a fix"),
  })
  .meta({ id: "Member" });

export const projectSchema = z
  .object({
    id: z.string(),
    workspace_id: z.string(),
    name: z.string(),
    created_at: z.iso.datetime(),
  })
  .meta({ id: "Project" });
export type Project = z.output<typeof projectSchema>;

export const workspaceSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    role: workspaceRoleSchema,
    is_qa: z.boolean(),
    projects: z.array(projectSchema),
  })
  .meta({ id: "Workspace" });

/**
 * What a token may do. No scope allows confirming or rejecting a fix, because
 * only a person may do that.
 */
export const tokenScopeSchema = z
  .enum(["reports:read", "reports:create", "reports:work"])
  .meta({ id: "TokenScope" });
export type TokenScope = z.output<typeof tokenScopeSchema>;

/** A short lowercase name, such as report or add-note. */
export const tourNameSchema = z
  .string()
  .max(40)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const seenTourSchema = z
  .object({
    version: z.int().min(1).max(10_000),
    outcome: z.enum(["completed", "skipped"]),
    last_step: tourNameSchema
      .nullable()
      .default(null)
      .describe("Where the person stopped, or null when they never started"),
  })
  .meta({ id: "SeenTour" });

export const tourSchema = z
  .object({
    id: tourNameSchema,
    ...seenTourSchema.shape,
    last_step: tourNameSchema.nullable(),
    at: z.iso.datetime(),
  })
  .meta({ id: "Tour" });
export type Tour = z.output<typeof tourSchema>;

export const meSchema = z
  .object({
    person: z.object({ id: memberIdSchema, name: z.string(), email: z.string() }),
    via_token: z.object({ project_id: z.string(), scopes: z.array(tokenScopeSchema) }).nullable(),
    workspaces: z.array(workspaceSchema),
    tours: z
      .array(tourSchema)
      .describe("Tours that this person completed or skipped. Always empty for a token"),
  })
  .meta({ id: "Me" });

export const accessTokenSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    scopes: z.array(tokenScopeSchema),
    created_at: z.iso.datetime(),
    expires_at: z.iso.datetime(),
    last_used_at: z.iso.datetime().nullable(),
  })
  .meta({ id: "AccessToken" });
export type AccessToken = z.output<typeof accessTokenSchema>;

/** Only someone signed in with this exact email address can accept it. */
export const invitationSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    role: invitedRoleSchema,
    is_qa: z.boolean(),
    invited_by: memberIdSchema,
    created_at: z.iso.datetime(),
    expires_at: z.iso.datetime(),
  })
  .meta({ id: "Invitation" });
export type Invitation = z.output<typeof invitationSchema>;

export const receivedInvitationSchema = z
  .object({
    id: z.string(),
    role: invitedRoleSchema,
    is_qa: z.boolean(),
    expires_at: z.iso.datetime(),
    untrusted: z
      .object({
        workspace: z.string(),
        invited_by: z.object({ name: z.string(), email: z.string() }),
      })
      .describe("Chosen by people whom this person may not know"),
  })
  .meta({ id: "ReceivedInvitation" });

export const connectionClientSchema = z.enum(["cli", "extension"]).meta({
  id: "ConnectionClient",
  description: "Decides the scopes: see CONNECTION_SCOPES",
});
export type ConnectionClient = z.output<typeof connectionClientSchema>;

/** What each program may do after sign-in through the browser. It cannot ask for more. */
export const CONNECTION_SCOPES: Record<ConnectionClient, readonly TokenScope[]> = {
  cli: ["reports:read", "reports:work"],
  extension: ["reports:create"],
};

const base64url = (characters: number) =>
  z
    .string()
    .length(characters)
    .regex(/^[\w-]+$/);

const redirectUri = z.string().max(300);
/** SHA-256 or 32 random bytes, as base64url. */
const CHARACTERS_OF_32_BYTES = 43;

const askingProgram = {
  client: connectionClientSchema,
  redirect_uri: redirectUri.describe("Copied from the address of the page"),
  state: z.string().min(16).max(200).describe("Copied from the address of the page"),
};

/** The answer of a person on the page /connect. */
export const connectionAnswerSchema = z
  .discriminatedUnion("answer", [
    z.object({
      answer: z.literal("allow"),
      ...askingProgram,
      code_challenge: base64url(CHARACTERS_OF_32_BYTES).describe(
        "SHA-256 of the code_verifier, as base64url",
      ),
      name: nameSchema.describe("Shown in the list of tokens, such as CLI on my-laptop"),
      project_id: z.string().min(1).max(MAX_ID),
    }),
    z.object({ answer: z.literal("deny"), ...askingProgram }),
  ])
  .meta({ id: "ConnectionAnswer" });

export const connectionCodeSchema = z
  .object({
    code: base64url(CHARACTERS_OF_32_BYTES),
    code_verifier: z
      .string()
      .min(CHARACTERS_OF_32_BYTES)
      .max(128)
      .regex(/^[\w.~-]+$/),
    redirect_uri: redirectUri,
  })
  .meta({ id: "ConnectionCode" });
