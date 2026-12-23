import type { TokenScope } from "@usetarsee/contract";
import { sql } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { Auth } from "./auth.ts";
import { asPerson, type Database, type Transaction } from "./db/client.ts";
import { Failure } from "./failure.ts";

const TOKEN_PREFIX = "ust_";

export const newSecret = () =>
  TOKEN_PREFIX + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");

// A plain hash is enough: the secret is 256 random bits, not a password.
export const hashSecret = (secret: string) =>
  new Bun.CryptoHasher("sha256").update(secret).digest("hex");

/** Who a request belongs to. A token always acts for a named person. */
export interface Actor {
  userId: string;
  token?: { id: string; projectId: string; scopes: TokenScope[] };
}

export interface AppEnv {
  Variables: { requestId: string; findActor: () => Promise<Actor | undefined>; origin: string };
}

export const identify = (db: Database, auth: Auth, publicUrl: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    let found: Promise<Actor | undefined> | undefined;
    const find = async (): Promise<Actor | undefined> => {
      const header = c.req.header("authorization");
      if (header !== undefined) {
        const secret = /^Bearer (ust_[\w-]{43})$/.exec(header)?.[1];
        if (!secret) return undefined;
        const { rows } = await db.execute<{
          id: string;
          user_id: string;
          project_id: string;
          scopes: TokenScope[];
        }>(sql`select * from app.find_token(${hashSecret(secret)})`);
        const token = rows[0];
        return (
          token && {
            userId: token.user_id,
            token: { id: token.id, projectId: token.project_id, scopes: token.scopes },
          }
        );
      }
      // The browser adds the cookie by itself, so make sure our own page asked.
      if (c.req.method !== "GET" && c.req.header("origin") !== publicUrl) {
        throw new Failure("not_allowed", "This request did not come from the web app.");
      }
      const person = await auth.personOf(c.req.raw.headers);
      return person && { userId: person.id };
    };
    c.set("findActor", () => (found ??= find()));
    await next();
  });

export interface Session {
  actor: Actor;
  /** One transaction that sees only what this actor may see. */
  run: <T>(work: (tx: Transaction) => Promise<T>) => Promise<T>;
}

type WithActor = { get: (key: "findActor") => AppEnv["Variables"]["findActor"] };

export async function requireActor(c: WithActor): Promise<Actor> {
  const actor = await c.get("findActor")();
  if (!actor) throw new Failure("not_signed_in", "Sign in, or send a token that still works.");
  return actor;
}

type Need = "person" | TokenScope | readonly TokenScope[];

/**
 * The one door to the data. Say what the route needs: `person` for signed-in
 * people only, or the scopes of which a token must have at least one.
 */
export async function enter(c: WithActor, db: Database, need: Need): Promise<Session> {
  const actor = await requireActor(c);
  if (actor.token) {
    if (need === "person") {
      throw new Failure("not_allowed", "Only a person signed in to the web app can do this.");
    }
    const scopes = typeof need === "string" ? [need] : need;
    if (!scopes.some((scope) => actor.token?.scopes.includes(scope))) {
      throw new Failure("not_allowed", `This token needs the scope ${scopes.join(" or ")}.`);
    }
  }
  const who = { userId: actor.userId, projectId: actor.token?.projectId };
  return { actor, run: (work) => asPerson(db, who, work) };
}
