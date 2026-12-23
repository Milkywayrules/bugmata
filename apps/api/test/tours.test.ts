import { expect, test } from "bun:test";
import * as api from "@usetarsee/contract/client";
import { failureOf, startApi } from "./setup.ts";

const server = await startApi();
const { client, me, project } = await server.signIn("new@example.test");
const toursOf = async (who = client) => (await api.getMe({ client: who })).tours;
const save = (tour: Parameters<typeof api.saveTour>[1], id = "report") =>
  api.saveTour(id, tour, { client });

test("a tour is remembered for its person only", async () => {
  expect(me.tours).toEqual([]);
  const saved = await save({ version: 1, outcome: "skipped" });
  expect(saved).toMatchObject({ id: "report", version: 1, outcome: "skipped", last_step: null });
  expect(await toursOf()).toEqual([saved]);
  const other = await server.signIn("other@example.test");
  expect(other.me.tours).toEqual([]);
});

test("a replay or an old tab takes nothing back", async () => {
  await save({ version: 2, outcome: "skipped", last_step: "events" });
  const done = await save({ version: 2, outcome: "completed", last_step: "done" });
  expect(await save({ version: 2, outcome: "skipped", last_step: "events" })).toEqual(done);
  expect(await save({ version: 2, outcome: "completed" })).toEqual(done);
  expect(await save({ version: 1, outcome: "completed" })).toEqual(done);
  expect(await save({ version: 3, outcome: "skipped" })).toMatchObject({
    version: 3,
    outcome: "skipped",
    last_step: null,
  });
});

test("a token neither sees nor saves tours", async () => {
  const token = await server.tokenFor(client, project.id, ["reports:read", "reports:work"]);
  expect(await toursOf(token)).toEqual([]);
  const call = api.saveTour("report", { version: 9, outcome: "completed" }, { client: token });
  expect((await failureOf(call)).code).toBe("not_allowed");
});

test("odd names and endless tours are refused", async () => {
  for (const id of ["Report", "a b", "x".repeat(41)]) {
    const call = save({ version: 1, outcome: "completed" }, id);
    expect((await failureOf(call)).code).toBe("invalid_request");
  }
  const known = (await toursOf()).length;
  for (let n = known; n < 50; n++) await save({ version: 1, outcome: "skipped" }, `tour-${n}`);
  const call = save({ version: 1, outcome: "skipped" }, "one-more");
  expect((await failureOf(call)).code).toBe("invalid_request");
  expect(await toursOf()).toHaveLength(50);
  // The ones that it knows still change.
  await save({ version: 2, outcome: "completed" }, "tour-49");
});

test("two tabs at once agree on one answer", async () => {
  const outcomes = ["skipped", "completed", "skipped"] as const;
  await Promise.all(outcomes.map((outcome) => save({ version: 1, outcome }, "tour-48")));
  const tour = (await toursOf()).find(({ id }) => id === "tour-48");
  expect(tour?.outcome).toBe("completed");
});
