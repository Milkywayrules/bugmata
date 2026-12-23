import { Client } from "pg";

/** Runs one of PostgreSQL's own tools. The password never appears in a list of processes. */
export async function runTool(command: string[], url?: string): Promise<void> {
  const env: Record<string, string> = { PATH: process.env["PATH"] ?? "" };
  if (url) {
    const { hostname, port, username, password, pathname, searchParams } = new URL(url);
    Object.assign(env, {
      PGHOST: searchParams.get("host") ?? hostname,
      PGPORT: port || "5432",
      PGUSER: decodeURIComponent(username),
      PGPASSWORD: decodeURIComponent(password),
      PGDATABASE: decodeURIComponent(pathname.slice(1)),
    });
    const mode = searchParams.get("sslmode");
    if (mode) env["PGSSLMODE"] = mode;
  }
  const run = Bun.spawn(command, { env, stdout: "ignore", stderr: "pipe" });
  const problem = await new Response(run.stderr).text();
  const code = await run.exited;
  if (code === 0) return;
  // pg_restore quotes the row that failed, and this ends up in the log.
  const table = /^pg_restore: .*COPY failed for table "(\w+)"/m.exec(problem)?.[1];
  const short = `code ${code}${table ? `, at the table ${table}` : ""}`;
  const why = command[0] === "pg_restore" ? short : problem.trim().slice(-500);
  throw new Error(`${command[0]} failed: ${why}`);
}

export async function withClient<T>(url: string, work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export interface Counts {
  users: number;
  workspaces: number;
  reports: number;
}

export async function countRows(client: Client): Promise<Counts> {
  const { rows } = await client.query<Counts>(
    `select (select count(*) from public.users)::int as users,
      (select count(*) from public.workspaces)::int as workspaces,
      (select count(*) from public.reports)::int as reports`,
  );
  return rows[0]!;
}
