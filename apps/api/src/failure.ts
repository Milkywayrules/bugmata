import type { ErrorBody, ErrorCode } from "@usetarsee/contract";

const STATUS = {
  invalid_request: 400,
  not_signed_in: 401,
  not_allowed: 403,
  needs_person: 403,
  not_found: 404,
  wrong_status: 409,
  upload_incomplete: 409,
  too_large: 413,
  unsupported_format: 422,
  too_many_requests: 429,
  internal: 500,
} as const satisfies Record<ErrorCode, number>;

/** An answer that the caller can act on. Anything else becomes `internal`. */
export class Failure extends Error {
  override name = "Failure";
  readonly code: ErrorCode;
  readonly fields: ErrorBody["error"]["fields"];

  constructor(code: ErrorCode, message: string, fields?: ErrorBody["error"]["fields"]) {
    super(message);
    this.code = code;
    this.fields = fields;
  }

  get status() {
    return STATUS[this.code];
  }

  get body(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields && { fields: this.fields }),
      },
    };
  }
}

/** The same answer for "does not exist" and "not yours", so ids cannot be probed. */
export const notFound = (what: string) =>
  new Failure("not_found", `There is no such ${what}, or you cannot open it.`);
