import { z } from "zod";

export const errorCodeSchema = z
  .enum([
    "invalid_request",
    "not_signed_in",
    "not_allowed",
    "not_found",
    "wrong_status",
    "needs_person",
    "too_large",
    "too_many_requests",
    "upload_incomplete",
    "unsupported_format",
    "internal",
  ])
  .meta({ id: "ErrorCode" });
export type ErrorCode = z.output<typeof errorCodeSchema>;

export const errorSchema = z
  .object({
    error: z.object({
      code: errorCodeSchema,
      message: z.string().describe("Written for people"),
      fields: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    }),
  })
  .meta({ id: "Error" });
export type ErrorBody = z.output<typeof errorSchema>;
