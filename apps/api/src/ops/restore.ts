import { Decrypter } from "age-encryption";
import type { S3File } from "bun";
import { inTempFolder } from "./backup.ts";
import { type Counts, countRows, runTool, withClient } from "./postgres.ts";

const ROLES = ["usetarsee_app", "usetarsee_worker", "usetarsee_backup"];

/**
 * Puts a stored backup into an empty database. Run the migration afterwards: it
 * gives the roles their passwords.
 */
export async function restore(from: S3File, key: string, adminUrl: string): Promise<void> {
  await withClient(adminUrl, async (client) => {
    const { rowCount } = await client.query(
      "select 1 from pg_tables where schemaname not in ('pg_catalog', 'information_schema')",
    );
    if (rowCount) throw new Error("This database is not empty. Restore into a new one.");
    // The rights in the backup name these roles.
    for (const role of ROLES) {
      const known = await client.query("select 1 from pg_roles where rolname = $1", [role]);
      if (!known.rowCount) await client.query(`create role ${role} nologin`);
    }
  });
  await inTempFolder(async (folder) => {
    const decrypter = new Decrypter();
    decrypter.addIdentity(key);
    const open = await decrypter.decrypt(from.stream());
    await Bun.write(`${folder}/dump`, new Response(open));
    const { pathname } = new URL(adminUrl);
    const database = decodeURIComponent(pathname.slice(1));
    await runTool(
      ["pg_restore", "--exit-on-error", "--no-owner", `--dbname=${database}`, `${folder}/dump`],
      adminUrl,
    );
  });
}

/**
 * An older backup would bring back sessions, tokens and invitations that someone
 * has ended since. So all of them end, and people start them again.
 */
export const endAllAccess = (adminUrl: string) =>
  withClient(adminUrl, (client) =>
    client.query(`
      delete from public.sessions;
      delete from public.verifications;
      delete from public.connection_codes;
      delete from public.invitations;
      update public.access_tokens set revoked_at = now() where revoked_at is null;`),
  );

/** Restores into a database that only lives for this test, and looks at what is in it. */
export async function testRestore(from: S3File, key: string, low: Counts, high: Counts) {
  await inTempFolder(async (folder) => {
    const data = `${folder}/data`;
    await runTool(["initdb", "--username=postgres", "--auth=trust", `--pgdata=${data}`]);
    const control = (...rest: string[]) =>
      runTool(["pg_ctl", `--pgdata=${data}`, "--wait", ...rest]);
    // It listens on a socket in this folder only, so nobody else can reach it.
    const options = `-k ${folder} -c listen_addresses='' -c fsync=off`;
    await control(`--log=${folder}/log`, `--options=${options}`, "start");
    try {
      const url = `postgres://postgres@localhost/postgres?host=${encodeURIComponent(folder)}`;
      await restore(from, key, url);
      await withClient(url, async (client) => {
        const found = await countRows(client);
        for (const table of ["users", "workspaces", "reports"] as const) {
          const [least, most] = [low[table], high[table]].toSorted((a, b) => a - b);
          if (found[table] < least! || found[table] > most!) {
            throw new Error(`The restored backup has ${found[table]} ${table}, not ${low[table]}`);
          }
        }
        const { rowCount } = await client.query(
          "select 1 from pg_tables where schemaname = 'public' and not rowsecurity and tablename in ('reports', 'captures', 'assets')",
        );
        if (rowCount) throw new Error("The restored backup has lost its row security");
      });
    } finally {
      await control("--mode=immediate", "stop");
    }
  });
}
