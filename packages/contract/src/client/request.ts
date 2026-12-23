import type { ErrorBody, ErrorCode } from "../error.ts";
import { API_PREFIX } from "../prefix.ts";

export interface ClientSettings {
  /** Address of the server, such as https://app.example. Empty for the same site. */
  server: string;
  /** Project token. Leave it out in the web app, which uses its session cookie. */
  token?: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Milliseconds before a request is given up. */
  timeout?: number;
}

/** The server answered with an error, or could not be reached (`status` 0). */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly code: ErrorCode | "unreachable" | "unexpected_answer";
  readonly fields: { path: string; message: string }[];

  constructor(
    status: number,
    code: ApiError["code"],
    message: string,
    fields: ApiError["fields"] = [],
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** What each generated function takes as its last argument. */
export type RequestOptions = RequestInit & { client?: ClientSettings };

const sameSite: ClientSettings = { server: "" };

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { client = sameSite, ...init } = options;
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (client.token) headers.set("authorization", `Bearer ${client.token}`);
  const timeout = AbortSignal.timeout(client.timeout ?? 30_000);

  let response: Response;
  let text: string;
  try {
    response = await (client.fetch ?? fetch)(
      `${client.server.replace(/\/+$/, "")}${API_PREFIX}${path}`,
      {
        ...init,
        headers,
        credentials: client.token ? "omit" : "same-origin",
        // A redirect could carry the token to another server.
        redirect: "error",
        signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
      },
    );
    text = await response.text();
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new ApiError(0, "unreachable", "The server could not be reached.");
  }

  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new ApiError(
      response.status,
      "unexpected_answer",
      "This address did not answer like a usetarsee server.",
    );
  }
  if (!response.ok) {
    // Something in front of our server, such as a proxy, may answer in its own way.
    const error = (answer as Partial<ErrorBody> | null)?.error;
    const known = typeof error?.code === "string" && typeof error.message === "string";
    throw new ApiError(
      response.status,
      known ? error.code : "unexpected_answer",
      known ? error.message : `The server answered with ${response.status}.`,
      known && Array.isArray(error.fields) ? error.fields : [],
    );
  }
  return answer as T;
}
