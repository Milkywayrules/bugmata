import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHandler } from "./server.ts";

let folder: string;
let handle: Awaited<ReturnType<typeof createHandler>>;
const env = {
  APP_ENV: "staging",
  S3_FILES_ENDPOINT: "https://files.example/x/",
  S3_FILES_BUCKET: "ours",
};
const get = (path: string, method = "GET") =>
  handle(new Request(`https://app.example${path}`, { method }));

beforeAll(async () => {
  folder = await mkdtemp(`${tmpdir()}/web-server-`);
  await Bun.write(`${folder}/index.html`, "<!doctype html>app");
  await Bun.write(`${folder}/assets/main-abc.js`, "1");
  handle = await createHandler(folder, env);
});
afterAll(() => rm(folder, { recursive: true }));

test("every address of the app gives the page, with all headers", async () => {
  for (const path of ["/", "/projects/prj_1", "/../../etc/passwd", "/%2e%2e/server.ts"]) {
    const answer = get(path);
    expect(answer.status).toBe(200);
    expect(await answer.text()).toBe("<!doctype html>app");
    expect(answer.headers.get("content-type")).toContain("text/html");
    expect(answer.headers.get("cache-control")).toBe("no-cache");
    expect(answer.headers.get("strict-transport-security")).toContain("max-age");
    const policy = answer.headers.get("content-security-policy");
    for (const kind of ["img", "media", "connect"]) {
      expect(policy).toContain(`${kind}-src 'self' https://files.example/x/ours/;`);
    }
  }
});

test("built files stay in the cache, and a missing one is no page", () => {
  expect(get("/assets/main-abc.js").headers.get("cache-control")).toContain("immutable");
  expect(get("/assets/old.js").status).toBe(404);
  expect(get("/assets/old.js").headers.get("content-security-policy")).toBeTruthy();
});

test("a wrong way to the API shows, and nothing can be sent here", () => {
  expect(get("/api/v1/me").status).toBe(502);
  expect(get("/", "POST").status).toBe(405);
});

test("it does not start without the exact address of the files", async () => {
  await expect(createHandler(folder, {})).rejects.toThrow("S3_FILES_ENDPOINT");
  for (const S3_FILES_ENDPOINT of [
    "files.example",
    "http://files.example",
    "https://files.example ",
    "https://files.example/;script-src *",
    "https://files.example,x",
    "https://files.example?x",
    "https://*",
    "https://key:secret@files.example",
  ]) {
    // oxlint-disable-next-line no-await-in-loop
    await expect(createHandler(folder, { ...env, S3_FILES_ENDPOINT })).rejects.toThrow(
      "S3_FILES_ENDPOINT",
    );
  }
  for (const S3_FILES_BUCKET of ["", " ours", "ours\n", "ours; script-src *", "a,b"]) {
    // oxlint-disable-next-line no-await-in-loop
    await expect(createHandler(folder, { ...env, S3_FILES_BUCKET })).rejects.toThrow(
      "S3_FILES_BUCKET",
    );
  }
});
