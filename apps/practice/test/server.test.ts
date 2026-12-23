import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { get, type Server } from "node:http";
import { bugIds, bugs, parseFixed } from "../src/bugs.ts";
import { inviteCode } from "../src/planted-secrets.ts";
import { createPracticeServer, listen } from "../src/server.ts";
import { Shops } from "../src/shop.ts";

const sendPhoto = async (url: string, name: string, bytes: number) => {
  const body = new Uint8Array(bytes);
  return (await fetch(`${url}/api/products/photo?name=${name}`, { method: "POST", body })).status;
};

describe("server", () => {
  let server: Server;
  let url: string;
  before(async () => {
    server = createPracticeServer();
    url = await listen(server);
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  const visit = async () => (await fetch(url)).headers.get("set-cookie")!.split(";")[0]!;
  const customers = async (cookie: string) =>
    (await (await fetch(`${url}/api/customers`, { headers: { cookie } })).json()) as unknown[];
  const add = (cookie: string, body: string) =>
    fetch(`${url}/api/customers`, { method: "POST", headers: { cookie }, body });

  test("every bug's page exists and blocks foreign scripts", async () => {
    for (const { page } of bugs) {
      const response = await fetch(url + page);
      assert.equal(response.status, 200, page);
      assert.match(response.headers.get("content-security-policy")!, /default-src 'self'/);
    }
  });

  test("the answer sheet lists every bug", async () => {
    const page = await (await fetch(`${url}/bugs`)).text();
    for (const { id } of bugs) assert.ok(page.includes(`<code>${id}</code>`), id);
  });

  test("visitors do not see each other's changes, and can start over", async () => {
    const [one, two] = [await visit(), await visit()];
    assert.equal(
      (await add(one, JSON.stringify({ name: "New Person", email: "new@example.com" }))).status,
      201,
    );
    assert.equal((await customers(one)).length, 13);
    assert.equal((await customers(two)).length, 12);
    await fetch(`${url}/api/reset`, { method: "POST", headers: { cookie: one } });
    assert.equal((await customers(one)).length, 12);
  });

  test("only listed files are served", async () => {
    for (const path of [
      "/..%2fpackage.json",
      "/%2e%2e/src/server.ts",
      "/pages/home.html",
      "/constructor",
      "/api/constructor",
    ]) {
      assert.equal((await fetch(url + path)).status, 404, path);
    }
  });

  test("a strange address is not a server error", async () => {
    const { hostname, port } = new URL(url);
    const status = await new Promise((resolve, reject) =>
      get({ hostname, port, path: "//" }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on("error", reject),
    );
    assert.equal(status, 404);
  });

  test("a photo as large as a camera makes is judged by its name", async () => {
    assert.equal(await sendPhoto(url, "a.JPG", 8_000_000), 415);
    assert.equal(await sendPhoto(url, "a.jpg", 8_000_000), 201);
    assert.equal(await sendPhoto(url, "a.jpg", 20_000_001), 413);
  });

  test("the shop really holds the planted invitation", async () => {
    assert.ok((await (await fetch(url)).text()).includes(inviteCode));
  });

  test("bad and oversized input is refused", async () => {
    const cookie = await visit();
    assert.equal((await add(cookie, "not json")).status, 400);
    assert.equal((await add(cookie, JSON.stringify({ name: 1, email: "x" }))).status, 400);
    assert.equal((await add(cookie, "x".repeat(100_001))).status, 413);
  });
});

test("only changed shops are kept, and the one used longest ago is forgotten first", () => {
  const shops = new Shops(2);
  const change = () => {
    const { id, shop } = shops.get(undefined, true);
    shop.shopName = "Changed";
    return id;
  };
  const [first, second] = [change(), change()];
  const name = (id: string) => shops.get(id, false).shop.shopName;
  for (let i = 0; i < 10; i++) shops.get(undefined, false);
  assert.equal(name(first), "Changed");
  change();
  assert.equal(name(first), "Changed");
  assert.equal(name(second), "Practice Roastery");
});

test("parseFixed reads all, none, a list, and refuses a typo", () => {
  assert.deepEqual(parseFixed("all"), new Set(bugIds));
  assert.equal(parseFixed("none").size, 0);
  assert.deepEqual(parseFixed("day-early, stale-search"), new Set(["day-early", "stale-search"]));
  assert.throws(() => parseFixed("day-erly"), /Unknown bug/);
});
