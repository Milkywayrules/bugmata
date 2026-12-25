import { expect, setSystemTime, spyOn, test } from "bun:test";
import * as api from "@bugmata/contract/client";
import { sampleCapture } from "@bugmata/contract/samples";
import { LIMITS, take, takeMail } from "../src/limits.ts";
import { failureOf, newReport, startApi } from "./setup.ts";

const server = await startApi({ MAIL_PER_DAY: "100", AUTH_TRUSTED_IP_HEADER: "x-real-ip" });
const qa = await server.signIn("qa@example.test");
const errorOf = async (call: Promise<unknown>) => (await failureOf(call)).code;
const setCount = (key: string, count: number) =>
  server.asOwner(
    "insert into counters values ($1, now(), $2) on conflict (key) do update set count = $2, started_at = now()",
    [key, count],
  );
const askForCode = (email: string, ip: string, type?: string) =>
  server.browser(ip).ask(email, type);

test("a limit holds when many ask at once, and ends with its time", async () => {
  const { most } = LIMITS.codesToAddressByCaller;
  const asked = () => take(server.db, "codesToAddressByCaller", "many");
  const answers = await Promise.all(Array.from({ length: most + 5 }, asked));
  expect(answers.filter(Boolean)).toHaveLength(most);
  await server.asOwner("update counters set started_at = now() - interval '16 minutes'");
  expect(await asked()).toBe(true);
});

test("a stranger who asks for many codes does not lock the person out", async () => {
  const email = "victim@example.test";
  await setCount(`codesToAddressByCaller:${email} 10.0.0.1`, LIMITS.codesToAddressByCaller.most);
  const sent = server.mails.length;
  expect((await askForCode("Victim@Example.test", "10.0.0.1")).status).toBe(429);
  expect(server.mails).toHaveLength(sent);
  await server.signIn(email, server.browser("10.0.0.2"));
});

test("a browser that signed in before gets a code when strangers used up all others", async () => {
  const email = "known@example.test";
  const mine = server.browser("10.0.6.1");
  await server.signIn(email, mine);
  // The rest of the office shares this address, and one of them is a nuisance.
  await setCount(`codesToAddressByCaller:${email} 10.0.6.1`, 1000);
  await setCount("codesByCaller:10.0.6.1", 1000);
  await setCount(`codesToAddressInAnHour:${email}`, 1000);
  await setCount(`codesToAddressInADay:${email}`, 1000);
  expect((await askForCode(email, "10.0.6.1")).status).toBe(429);
  expect((await mine.ask(email)).status).toBe(200);

  // Only at its own address, and only while the note is real and fresh.
  expect((await mine.ask("someone-else@example.test")).status).toBe(429);
  const [name, note] = /[^ ]*known_[^;]*/.exec(mine.cookie())![0].split("=");
  const [until, proof] = note!.split(".");
  const send = (value: string) =>
    server.post(
      "/api/auth/email-otp/send-verification-otp",
      { email, type: "sign-in" },
      { cookie: `${name}=${value}`, "x-real-ip": "10.0.6.1" },
    );
  expect((await send(`${until}.${proof}`)).status).toBe(200);
  expect((await send(`${Number(until) + 1}.${proof}`)).status).toBe(429);
  setSystemTime(new Date(Number(until) + 1));
  try {
    expect((await send(`${until}.${proof}`)).status).toBe(429);
  } finally {
    setSystemTime();
  }
});

test("many known browsers get no more codes than one", async () => {
  const email = "collector@example.test";
  const caller = "10.0.7.1";
  const full = async (key: string) => setCount(key, 1000);
  const browsers = [server.browser(caller), server.browser(caller), server.browser(caller)];
  for (const one of browsers) await server.signIn(email, one);
  await full(`codesToAddressInAnHour:${email}`);
  const { most } = LIMITS.codesToAddressWhenKnown;
  const statuses = [];
  for (let i = 0; i <= most; i++) statuses.push((await browsers[i % 3]!.ask(email)).status);
  expect(statuses).toEqual([...Array.from({ length: most }, () => 200), 429]);

  for (const key of [
    `codesToAddressWhenKnown:${email}`,
    `codesToAddressWhenKnownInADay:${email}`,
    `codesByCallerWhenKnown:${caller}`,
  ]) {
    await server.asOwner("delete from counters where key like '%WhenKnown%'");
    expect((await browsers[0]!.ask(email)).status).toBe(200);
    await full(key);
    expect((await browsers[0]!.ask(email)).status).toBe(429);
  }
  // With its own limits used up, it may still ask like everyone else.
  await setCount(`codesToAddressInAnHour:${email}`, 0);
  await setCount(`codesToAddressByCaller:${email} ${caller}`, 0);
  expect((await browsers[0]!.ask(email)).status).toBe(200);
});

test("one caller at their limit leaves codes for another", () => {
  const perHour = 4 * LIMITS.codesToAddressByCaller.most;
  expect(LIMITS.codesToAddressInAnHour.most).toBeGreaterThan(perHour);
});

test("a request that sends no mail is refused and counts for nothing", async () => {
  const email = "silent@example.test";
  for (const type of ["forget-password", "email-verification", "nonsense"]) {
    expect((await askForCode(email, "10.0.1.1", type)).status).toBe(400);
  }
  expect((await askForCode("not an address", "10.0.1.2")).status).toBe(400);
  expect(
    await server.asOwner(
      "select key from counters where key like '%silent%' or key like '%10.0.1%'",
    ),
  ).toEqual([]);
});

test("neighbours in one IPv6 /48 count as one caller", async () => {
  const email = "six@example.test";
  const limit = LIMITS.codesToAddressByCaller.most;
  await askForCode(email, "2001:db8:1:1::1");
  const [row] = await server.asOwner(
    "select key from counters where key like 'codesToAddressByCaller:six%'",
  );
  await setCount(row.key, limit);
  expect((await askForCode(email, "2001:db8:1:ffff::9")).status).toBe(429);
  expect((await askForCode(email, "2001:db8:2:1::1")).status).toBe(200);
});

test("without a usable address of the caller, no code goes out", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  try {
    const sent = server.mails.length;
    for (const address of ["10.0.4.1, 10.0.4.2", "10.0.4"]) {
      expect((await askForCode("two@example.test", address)).status).toBe(400);
    }
    expect(server.mails).toHaveLength(sent);
    expect(JSON.stringify(quiet.mock.calls)).toContain("trusted-ip-header-unusable");
    expect(JSON.stringify(quiet.mock.calls)).not.toContain("10.0.4");
  } finally {
    quiet.mockRestore();
  }
});

test("codes end for a caller who tries many addresses, and for a flooded address", async () => {
  for (const limit of ["codesToAddressByCallerInADay", "codesToAddressInAnHour"] as const) {
    const who = limit === "codesToAddressInAnHour" ? "" : " 10.0.2.3";
    await setCount(
      `${limit}:${limit}@example.test${who}`.replace(/:.*@/, (m) => m.toLowerCase()),
      LIMITS[limit].most,
    );
    expect((await askForCode(`${limit}@example.test`, "10.0.2.3")).status).toBe(429);
  }
  await setCount("codesByCaller:10.0.2.1", LIMITS.codesByCaller.most);
  expect((await askForCode("one@example.test", "10.0.2.1")).status).toBe(429);
  await setCount("codesToAddressInADay:one@example.test", LIMITS.codesToAddressInADay.most);
  expect((await askForCode("one@example.test", "10.0.2.2")).status).toBe(429);
});

test("a person cannot send reports without end, and a repeat costs nothing", async () => {
  const key = `reportsByPerson:${qa.me.person.id}`;
  const client_id = crypto.randomUUID();
  await setCount(key, LIMITS.reportsByPerson.most - 1);
  const first = await newReport(qa.client, qa.project.id, { client_id });
  expect(await errorOf(newReport(qa.client, qa.project.id))).toBe("too_many_requests");
  const again = await newReport(qa.client, qa.project.id, { client_id });
  expect(again.report.id).toBe(first.report.id);
  const { reports } = await api.listReports(qa.project.id, undefined, { client: qa.client });
  expect(reports).toHaveLength(1);
});

test("the same goes for captures and files on a report", async () => {
  await setCount(`reportsByPerson:${qa.me.person.id}`, 0);
  const { report } = await newReport(qa.client, qa.project.id);
  await setCount(`addedCapturesByPerson:${qa.me.person.id}`, LIMITS.addedCapturesByPerson.most);
  const capture = { ...sampleCapture, client_id: crypto.randomUUID() } as never;
  expect(
    await errorOf(api.addCapture(report.id, { role: "before", capture }, { client: qa.client })),
  ).toBe("too_many_requests");
  expect(
    await errorOf(
      api.addFiles(
        report.id,
        { files: [{ kind: "screenshot", media_type: "image/png", bytes: 1 }] },
        { client: qa.client },
      ),
    ),
  ).toBe("too_many_requests");
});

const invite = (email: string) =>
  api.createInvitation(qa.workspace.id, { email }, { client: qa.client });
const invited = async () =>
  (await api.listInvitations(qa.workspace.id, { client: qa.client })).invitations.map(
    ({ email }) => email,
  );

test("a flooded address gets no more mail, but a real invitation still waits there", async () => {
  const email = "flood@example.test";
  await setCount(`invitationsToAddress:${email}`, LIMITS.invitationsToAddress.most);
  const sent = server.mails.length;
  expect((await invite(email)).email_sent).toBe(false);
  expect(server.mails).toHaveLength(sent);
  expect(await invited()).toContain(email);
});

test("a person cannot invite without end", async () => {
  await setCount(`invitationsByPerson:${qa.me.person.id}`, LIMITS.invitationsByPerson.most);
  expect(await errorOf(invite("fresh@example.test"))).toBe("too_many_requests");
  await setCount(`invitationsByPerson:${qa.me.person.id}`, 0);
});

test("a mail server that is down does not cost an earlier invitation", async () => {
  const email = "outage@example.test";
  expect((await invite(email)).email_sent).toBe(true);
  server.mailServer.works = false;
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await invite(email)).email_sent).toBe(false);
    expect(JSON.stringify(quiet.mock.calls)).not.toContain(email);
  } finally {
    server.mailServer.works = true;
    quiet.mockRestore();
  }
  expect(await invited()).toContain(email);
});

test("near the provider's limit only sign-in codes go out, and the log says so", async () => {
  await setCount("mail", 69);
  const warn = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await askForCode("last@example.test", "10.0.3.1")).status).toBe(200);
    expect(JSON.stringify(warn.mock.calls)).toContain("mail-limit-near");
  } finally {
    warn.mockRestore();
  }
  expect((await invite("waits@example.test")).email_sent).toBe(false);
  expect((await askForCode("still@example.test", "10.0.3.2")).status).toBe(200);
});

test("a mail limit too small for other mail lets none through", async () => {
  await server.asOwner("delete from counters where key = 'mail'");
  expect(await takeMail(server.db, 1, "other")).toBe(false);
  expect(await takeMail(server.db, 1, "code")).toBe(true);
});
