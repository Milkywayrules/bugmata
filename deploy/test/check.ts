// Runs inside the network of compose.yml, see run.ts. It uses the server the way a
// person does, through the proxy, and then looks behind it.
import { strict as assert } from "node:assert";
import * as api from "@bugmata/contract/client";
import { sampleCapture } from "@bugmata/contract/samples";
import { S3Client } from "bun";
import { Client } from "pg";

const site = "https://app.staging.test";
const email = "qa@example.test";
const step = (what: string) => console.log(`  ok  ${what}`);

async function until<T>(what: string, look: () => Promise<T | undefined | false>): Promise<T> {
  for (let i = 0; i < 90; i++) {
    const found = await look().catch(() => undefined);
    if (found) return found;
    await Bun.sleep(1000);
  }
  throw new Error(`Waited too long for ${what}`);
}

await until("the API", async () => (await fetch(`${site}/api/health`)).ok);
step("all parts started together, and the API waited for the database");

const page = await fetch(`${site}/projects/x`);
assert.match(await page.text(), /<div id="app">/);
assert.match(
  page.headers.get("content-security-policy")!,
  /connect-src 'self' https:\/\/files\.staging\.test\/files\/;/,
);
assert.ok(page.headers.get("strict-transport-security"));
step("the web app comes with its headers");

// Sign in. The mail travels through an encrypted connection to a real mail server.
let cookie = "";
async function send(path: string, body: object, headers: Record<string, string> = {}) {
  const answer = await fetch(`${site}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: site, cookie, ...headers },
    body: JSON.stringify(body),
  });
  assert.equal(answer.status, 200, await answer.clone().text());
  const cookies = answer.headers.getSetCookie();
  for (const line of cookies) assert.match(line, /^__Secure-.*; Secure/i);
  cookie = [cookie, ...cookies.map((line) => line.split(";")[0])].filter(Boolean).join("; ");
}
await send(
  "email-otp/send-verification-otp",
  { email, type: "sign-in" },
  { "x-real-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7" },
);
const otp = await until("the code", async () => {
  const inbox = (await (await fetch("http://mail:8025/api/v1/messages")).json()) as {
    messages: { Subject: string }[];
  };
  return /\d{6}/.exec(inbox.messages[0]?.Subject ?? "")?.[0];
});
await send("sign-in/email-otp", { email, otp });
step("a person signs in with a code from their mail");

const owner = new Client({ connectionString: process.env["DB_ADMIN_URL"] });
await owner.connect();
const { rows: callers } = await owner.query(
  "select key from counters where key like 'codesByCaller:%'",
);
assert.equal(callers.length, 1);
assert.doesNotMatch(callers[0].key, /203\.0\.113/);
step("nobody can invent the address they come from");

const client: api.ClientSettings = {
  server: site,
  fetch: (url, init) => {
    const headers = new Headers(init.headers);
    headers.set("cookie", cookie);
    headers.set("origin", site);
    return fetch(url, { ...init, headers });
  },
};
const { version } = await api.getMeta({ client });
assert.ok(version.endsWith(`+${process.env["EXPECTED_COMMIT"]}`), version);
step("the server says which commit it runs");
const me = await api.getMe({ client });
const image = new Uint8Array(64);
image.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const { report, uploads } = await api.createReport(
  me.workspaces[0]!.projects[0]!.id,
  {
    title: "Total is wrong",
    expected: "The total is zero",
    actual: "The discount stays",
    capture: {
      ...sampleCapture,
      client_id: crypto.randomUUID(),
      assets: [{ kind: "screenshot", media_type: "image/png", bytes: 64, taken_ms: 1 }],
    } as never,
  },
  { client },
);
const upload = uploads[0]!;
assert.ok(upload.url.startsWith("https://files.staging.test/"));
const put = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: image });
assert.ok(put.ok, `Storage answered ${put.status}`);
await api.completeAsset(upload.asset_id, { client });
const link = await api.getAssetLink(upload.asset_id, { client });
assert.deepEqual(new Uint8Array(await (await fetch(link.url)).arrayBuffer()), image);
step("a report with a picture goes in and comes out");

const { rows: roles } = await owner.query(
  "select rolname, rolsuper, rolbypassrls from pg_roles where rolname like 'bugmata_%' order by 1",
);
assert.deepEqual(
  roles.map((role) => [role.rolname, role.rolsuper, role.rolbypassrls]),
  [
    ["bugmata_app", false, false],
    ["bugmata_backup", false, true],
    ["bugmata_worker", false, false],
  ],
);
const asBackup = new Client({
  connectionString: "postgres://bugmata_backup:backup@postgres:5432/bugmata",
});
await asBackup.connect();
assert.equal((await asBackup.query("select 1 from reports")).rowCount, 1);
await assert.rejects(asBackup.query("delete from reports"), /permission denied/);
await asBackup.end();
step("the backup role reads everything and changes nothing");

const signs = async () =>
  (await (await fetch("https://alerts.staging.test/")).json()) as { path: string; body: string }[];
for (const part of ["api", "worker", "site", "backup"]) {
  await until(`a sign of life from ${part}`, async () =>
    (await signs()).some(({ path }) => path === `/key/staging-${part}?create=1`),
  );
}
assert.deepEqual(
  (await signs()).filter(({ path }) => path.includes("/fail")),
  [],
);
step("the API, the worker, the site check and the backup report that they work");

const store = (bucket: string) =>
  new S3Client({
    endpoint: "https://files.staging.test",
    region: "us-east-1",
    accessKeyId: "test",
    secretAccessKey: "testtest",
    bucket,
  });
const [hourly] = (await store("backups").list({ prefix: "hourly/" })).contents ?? [];
const sealed = await store("backups").file(hourly!.key).bytes();
assert.match(new TextDecoder().decode(sealed.slice(0, 21)), /^age-encryption\.org\/v1/);
assert.ok(!Buffer.from(sealed).includes("bugmata_app"));
assert.equal((await store("backups").list({ prefix: "restore-tests/" })).contents?.length, 1);
assert.equal((await store("copies").list({ prefix: "weekly/" })).contents?.length, 1);
step("the backup is encrypted, restored once as a test, and copied to a second place");

await owner.end();
console.log(`report ${report.id}`);
