import { z } from "zod";
import { memberIdSchema } from "./report.ts";

export const workspaceRoleSchema = z
  .enum(["owner", "admin", "member"])
  .meta({ id: "WorkspaceRole" });

export const memberSchema = z
  .object({
    id: memberIdSchema,
    name: z.string(),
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

export const meSchema = z
  .object({
    person: z.object({ id: memberIdSchema, name: z.string(), email: z.string() }),
    via_token: z.object({ project_id: z.string(), scopes: z.array(tokenScopeSchema) }).nullable(),
    workspaces: z.array(workspaceSchema),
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
