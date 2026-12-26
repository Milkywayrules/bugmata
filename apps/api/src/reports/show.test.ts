import { expect, test } from "bun:test";
import { NEVER_COLLECTED } from "@bugmata/contract";
import * as api from "@bugmata/contract/client";
import { newReport, startApi } from "../../test/setup.ts";

const { asOwner, signIn } = await startApi();

test("a stored report does not take what we never collect for a gap", async () => {
  const { client, project } = await signIn("qa@example.com");
  const { report, capture_id } = await newReport(client, project.id);
  // As the extension has always sent it, so this is what the reports from before hold.
  const stored = [...NEVER_COLLECTED, "microphone", "page_sound"];
  await asOwner("update captures set not_captured = $1 where id = $2", [
    JSON.stringify(stored),
    capture_id,
  ]);
  const { missing } = await api.getReport(report.id, undefined, { client });
  const never = missing.filter(({ why }) => why === "never_collected").map(({ what }) => what);
  expect(never).toEqual([
    "request_bodies",
    "typed_values",
    "url_parameters",
    "page_text",
    "worker_requests",
  ]);
  expect(missing).toContainEqual({ what: "microphone", why: "not_recorded" });
});
