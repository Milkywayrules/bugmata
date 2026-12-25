import { describe, expect, test } from "bun:test";
import * as api from "@bugmata/contract/client";
import { sql } from "drizzle-orm";
import { asPerson, lockWorkspace } from "../src/db/client.ts";
import { failureOf, newReport, startApi } from "./setup.ts";

const server = await startApi();
type Person = Awaited<ReturnType<typeof server.signIn>>;
let people = 0;
const someone = (name: string) => server.signIn(`${name}-${++people}@example.test`);

async function join(
  inviter: Person,
  person: Person,
  as: { role?: "admin" | "member"; is_qa?: boolean } = {},
) {
  const workspaceId = inviter.workspace.id;
  const { id } = await api.createInvitation(
    workspaceId,
    { email: person.me.person.email, ...as },
    { client: inviter.client },
  );
  await api.acceptInvitation(id, { client: person.client });
}
const member = async (by: Person, workspaceId: string, person: Person) =>
  (await api.listMembers(workspaceId, { client: by.client })).members.find(
    ({ id }) => id === person.me.person.id,
  );

/** Runs SQL as a person, past the checks of the API. */
const direct = (person: Person, query: ReturnType<typeof sql>) =>
  asPerson(server.db, { userId: person.me.person.id }, (tx) => tx.execute(query));

/** Makes the call while someone else holds the lock and has not written their change yet. */
async function whileChanging<T>(
  by: Person,
  workspaceId: string,
  call: () => Promise<T>,
  change: ReturnType<typeof sql>,
): Promise<T> {
  const { answer } = await asPerson(server.db, { userId: by.me.person.id }, async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const early = call();
    // Without the lock, the call would be done by then.
    await Bun.sleep(300);
    expect((await tx.execute(change)).rowCount).toBe(1);
    return { answer: early };
  });
  return answer;
}

/** A workspace with an owner, an admin and a member. */
async function team() {
  const owner = await someone("owner");
  const admin = await someone("admin");
  const plain = await someone("plain");
  await join(owner, admin, { role: "admin" });
  await join(owner, plain);
  return { owner, admin, plain, id: owner.workspace.id };
}
const errorOf = async (call: Promise<unknown>) => (await failureOf(call)).code;

describe("invitations", () => {
  test("an invited person joins with the promised role and sees the projects", async () => {
    const owner = await someone("owner");
    const guest = await someone("guest");
    const email = guest.me.person.email;
    await api.createInvitation(
      owner.workspace.id,
      { email: email.toUpperCase(), is_qa: true },
      { client: owner.client },
    );
    const mail = server.mails.at(-1)!;
    expect(mail.to).toBe(email);
    expect(mail.text).toContain(`${server.config.APP_PUBLIC_URL}/invitations`);

    const { invitations } = await api.listReceivedInvitations({ client: guest.client });
    expect(invitations).toHaveLength(1);
    expect(invitations[0]!.untrusted.invited_by.email).toBe(owner.me.person.email);
    expect(
      await errorOf(api.listReports(owner.project.id, undefined, { client: guest.client })),
    ).toBe("not_found");

    const joined = await api.acceptInvitation(invitations[0]!.id, { client: guest.client });
    expect(joined.workspace_id).toBe(owner.workspace.id);
    expect(await member(owner, owner.workspace.id, guest)).toMatchObject({
      role: "member",
      is_qa: true,
    });
    await api.listReports(owner.project.id, undefined, { client: guest.client });
    expect(await errorOf(api.acceptInvitation(invitations[0]!.id, { client: guest.client }))).toBe(
      "not_found",
    );
  });

  test("nobody else can use or see an invitation", async () => {
    const owner = await someone("owner");
    const thief = await someone("thief");
    const { id } = await api.createInvitation(
      owner.workspace.id,
      { email: "victim@example.test" },
      { client: owner.client },
    );
    expect((await api.listReceivedInvitations({ client: thief.client })).invitations).toEqual([]);
    expect(await errorOf(api.acceptInvitation(id, { client: thief.client }))).toBe("not_found");
    expect(await errorOf(api.declineInvitation(id, { client: thief.client }))).toBe("not_found");
  });

  test("a declined, revoked, replaced or expired invitation does not work", async () => {
    const owner = await someone("owner");
    const invite = (email: string) =>
      api.createInvitation(owner.workspace.id, { email }, { client: owner.client });
    const accept = async (id: string, guest: Person) =>
      errorOf(api.acceptInvitation(id, { client: guest.client }));
    const declines = await someone("guest");
    const revoked = await someone("guest");
    const late = await someone("guest");
    const twice = await someone("guest");

    const one = await invite(declines.me.person.email);
    await api.declineInvitation(one.id, { client: declines.client });
    expect(await accept(one.id, declines)).toBe("not_found");

    const two = await invite(revoked.me.person.email);
    await api.revokeInvitation(owner.workspace.id, two.id, { client: owner.client });
    expect(await accept(two.id, revoked)).toBe("not_found");

    const three = await invite(late.me.person.email);
    await server.asOwner("update invitations set expires_at = now() where id = $1", [three.id]);
    expect(await accept(three.id, late)).toBe("not_found");

    const old = await invite(twice.me.person.email);
    const fresh = await invite(twice.me.person.email);
    expect(await accept(old.id, twice)).toBe("not_found");
    await api.acceptInvitation(fresh.id, { client: twice.client });
    expect(await errorOf(invite(twice.me.person.email))).toBe("invalid_request");
  });

  test("an invitation dies when its sender may not invite any more", async () => {
    const { owner, admin, id } = await team();
    const guest = await someone("guest");
    const sent = await api.createInvitation(
      id,
      { email: guest.me.person.email },
      { client: admin.client },
    );
    await api.updateMember(id, admin.me.person.id, { role: "member" }, { client: owner.client });
    expect((await api.listReceivedInvitations({ client: guest.client })).invitations).toEqual([]);
    expect((await api.listInvitations(id, { client: owner.client })).invitations).toEqual([]);
    expect(await errorOf(api.acceptInvitation(sent.id, { client: guest.client }))).toBe(
      "not_found",
    );
    // Nor later, when the sender gets the role back.
    await api.updateMember(id, admin.me.person.id, { role: "admin" }, { client: owner.client });
    expect(await errorOf(api.acceptInvitation(sent.id, { client: guest.client }))).toBe(
      "not_found",
    );
  });

  test("nor does it come back when a removed sender returns", async () => {
    const { owner, admin, id } = await team();
    const guest = await someone("guest");
    const sent = await api.createInvitation(
      id,
      { email: guest.me.person.email },
      { client: admin.client },
    );
    await api.removeMember(id, admin.me.person.id, { client: owner.client });
    await join(owner, admin, { role: "admin" });
    expect(await errorOf(api.acceptInvitation(sent.id, { client: guest.client }))).toBe(
      "not_found",
    );
  });

  test("an invitation waits for a change of its sender that is under way", async () => {
    const { owner, admin, id } = await team();
    const guest = await someone("guest");
    const sent = await api.createInvitation(
      id,
      { email: guest.me.person.email },
      { client: admin.client },
    );
    const answer = await whileChanging(
      owner,
      id,
      () => errorOf(api.acceptInvitation(sent.id, { client: guest.client })),
      sql`update memberships set role = 'member'
        where workspace_id = ${id} and user_id = ${admin.me.person.id}`,
    );
    expect(answer).toBe("not_found");
  });

  test("an admin cannot take back or replace what an owner sent to an admin", async () => {
    const { owner, admin, id } = await team();
    const email = "boss@example.test";
    const sent = await api.createInvitation(id, { email, role: "admin" }, { client: owner.client });
    expect(await errorOf(api.revokeInvitation(id, sent.id, { client: admin.client }))).toBe(
      "not_found",
    );
    expect(await errorOf(api.createInvitation(id, { email }, { client: admin.client }))).toBe(
      "not_allowed",
    );
    // Once it has expired, it is in nobody's way.
    await server.asOwner("update invitations set expires_at = now() where id = $1", [sent.id]);
    await api.createInvitation(id, { email }, { client: admin.client });
  });

  test("an address that nobody has verified accepts nothing", async () => {
    const owner = await someone("owner");
    const guest = await someone("guest");
    const { id } = await api.createInvitation(
      owner.workspace.id,
      { email: guest.me.person.email },
      { client: owner.client },
    );
    await server.asOwner("update users set email_verified = false where id = $1", [
      guest.me.person.id,
    ]);
    expect(await errorOf(api.acceptInvitation(id, { client: guest.client }))).toBe("not_found");
  });

  test("an admin invites members only, and a member nobody", async () => {
    const { admin, plain, id } = await team();
    const email = "new@example.test";
    expect(
      await errorOf(api.createInvitation(id, { email, role: "admin" }, { client: admin.client })),
    ).toBe("not_allowed");
    expect(await errorOf(api.createInvitation(id, { email }, { client: plain.client }))).toBe(
      "not_allowed",
    );
    expect(await errorOf(api.listInvitations(id, { client: plain.client }))).toBe("not_allowed");
    await api.createInvitation(id, { email }, { client: admin.client });
  });

  test("two invitations at once leave one", async () => {
    const owner = await someone("owner");
    const email = "both@example.test";
    await Promise.all(
      [1, 2].map(() =>
        api.createInvitation(owner.workspace.id, { email }, { client: owner.client }),
      ),
    );
    const { invitations } = await api.listInvitations(owner.workspace.id, {
      client: owner.client,
    });
    expect(invitations).toHaveLength(1);
  });
});

describe("roles", () => {
  test("only an owner or admin renames the workspace", async () => {
    const { admin, plain, id } = await team();
    const rename = (by: Person) => api.renameWorkspace(id, { name: "Shop" }, { client: by.client });
    expect(await errorOf(rename(plain))).toBe("not_allowed");
    await rename(admin);
    const me = await api.getMe({ client: plain.client });
    expect(me.workspaces.map(({ name }) => name)).toContain("Shop");
  });

  test("an admin changes members, and never someone's or their own power", async () => {
    const { owner, admin, plain, id } = await team();
    const change = (person: Person, to: Parameters<typeof api.updateMember>[2]) =>
      api.updateMember(id, person.me.person.id, to, { client: admin.client });
    expect(await change(plain, { is_qa: true })).toMatchObject({ role: "member", is_qa: true });
    expect(await errorOf(change(plain, { role: "admin" }))).toBe("not_allowed");
    expect(await errorOf(change(admin, { role: "owner" }))).toBe("not_allowed");
    expect(await errorOf(change(owner, { is_qa: false }))).toBe("not_allowed");
    expect(await errorOf(api.removeMember(id, owner.me.person.id, { client: admin.client }))).toBe(
      "not_allowed",
    );
    await api.removeMember(id, plain.me.person.id, { client: admin.client });
  });

  test("a member changes nobody, but may leave", async () => {
    const { owner, admin, plain, id } = await team();
    for (const person of [owner, admin, plain]) {
      expect(
        await errorOf(
          api.updateMember(id, person.me.person.id, { is_qa: true }, { client: plain.client }),
        ),
      ).toBe("not_allowed");
    }
    expect(await errorOf(api.removeMember(id, admin.me.person.id, { client: plain.client }))).toBe(
      "not_allowed",
    );
    await api.removeMember(id, plain.me.person.id, { client: plain.client });
    expect(await errorOf(api.listMembers(id, { client: plain.client }))).toBe("not_found");
  });

  test("only owners and admins see the addresses of members", async () => {
    const { owner, admin, plain, id } = await team();
    const everyone = [owner, admin, plain].map((person) => person.me.person.email);
    const seenBy = async (person: Person) =>
      (await api.listMembers(id, { client: person.client })).members.map(({ email }) => email);
    expect(await seenBy(owner)).toEqual(everyone);
    expect(await seenBy(admin)).toEqual(everyone);
    expect(await seenBy(plain)).toEqual([null, null, null]);
    const changed = await api.updateMember(
      id,
      admin.me.person.id,
      { role: "member" },
      { client: owner.client },
    );
    expect(changed.email).toBe(admin.me.person.email);
    expect(await seenBy(admin)).toEqual([null, null, null]);
  });

  test("a workspace keeps an owner, even when two leave at once", async () => {
    const { owner, admin, id } = await team();
    const leave = (person: Person) =>
      api.removeMember(id, person.me.person.id, { client: person.client });
    expect(await errorOf(leave(owner))).toBe("not_allowed");
    expect(
      await errorOf(
        api.updateMember(id, owner.me.person.id, { role: "admin" }, { client: owner.client }),
      ),
    ).toBe("not_allowed");
    await api.updateMember(id, admin.me.person.id, { role: "owner" }, { client: owner.client });
    const left = await Promise.allSettled([leave(owner), leave(admin)]);
    expect(left.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const owners = await server.asOwner(
      "select 1 from memberships where workspace_id = $1 and role = 'owner'",
      [id],
    );
    expect(owners).toHaveLength(1);
  });

  test("tokens of a removed member stay dead after a new invitation", async () => {
    const { owner, plain, id } = await team();
    const token = await server.tokenFor(plain.client, owner.project.id, ["reports:read"]);
    await api.getMe({ client: token });
    await api.removeMember(id, plain.me.person.id, { client: owner.client });
    await join(owner, plain);
    expect(await errorOf(api.getMe({ client: token }))).toBe("not_signed_in");
  });

  test("a token that is made during a removal does not outlive it", async () => {
    const { owner, plain, id } = await team();
    const made = await Promise.allSettled([
      api.removeMember(id, plain.me.person.id, { client: owner.client }),
      ...Array.from({ length: 8 }, () =>
        server.tokenFor(plain.client, owner.project.id, ["reports:read"]),
      ),
    ]);
    expect(made[0]!.status).toBe("fulfilled");
    const alive = await server.asOwner(
      "select 1 from access_tokens where user_id = $1 and workspace_id = $2 and revoked_at is null",
      [plain.me.person.id, id],
    );
    expect(alive).toEqual([]);
  });

  test("a new token waits for a removal that is under way", async () => {
    const { owner, plain, id } = await team();
    const answer = await whileChanging(
      owner,
      id,
      () => errorOf(server.tokenFor(plain.client, owner.project.id, ["reports:read"])),
      sql`delete from memberships where workspace_id = ${id} and user_id = ${plain.me.person.id}`,
    );
    expect(answer).toBe("not_found");
  });

  test("the database also guards invitations, names, codes and removals", async () => {
    const { owner, admin, plain, id } = await team();
    await api.createInvitation(
      id,
      { email: "vip@example.test", role: "admin" },
      { client: owner.client },
    );
    const invite = (by: Person, role: string, sender = by) => sql`
      insert into invitations (id, workspace_id, email, role, is_qa, invited_by, expires_at)
      values (${`inv_${crypto.randomUUID()}`}, ${id}, 'x@example.test', ${role}, false, ${sender.me.person.id}, now())`;
    // The same insert works for someone who may, so the refusals below mean something.
    await direct(admin, invite(admin, "member"));
    await direct(owner, sql`delete from invitations where email = 'x@example.test'`);
    await expect(direct(plain, invite(plain, "member"))).rejects.toThrow();
    await expect(direct(admin, invite(admin, "admin"))).rejects.toThrow();
    await expect(direct(admin, invite(admin, "admin", owner))).rejects.toThrow();

    const nothing = [
      [plain, sql`select 1 from invitations`],
      [plain, sql`update workspaces set name = 'x' where id = ${id}`],
      [admin, sql`delete from invitations where role = 'admin'`],
      [admin, sql`delete from memberships where role = 'owner' and workspace_id = ${id}`],
      [plain, sql`delete from memberships where user_id <> ${plain.me.person.id}`],
    ] as const;
    for (const [person, query] of nothing) expect((await direct(person, query)).rowCount).toBe(0);

    const codeFor = (person: Person, hash: string) => sql`
      insert into connection_codes (code_hash, workspace_id, project_id, user_id, client, name, redirect_uri, code_challenge, expires_at)
      values (${hash}, ${id}, ${owner.project.id}, ${person.me.person.id}, 'cli', 'x', 'x', 'x', now())`;
    await direct(plain, codeFor(plain, "own"));
    await expect(direct(plain, codeFor(owner, "other"))).rejects.toThrow();
  });

  test("the database also refuses a grab for power", async () => {
    const { owner, admin, plain, id } = await team();
    const as = (person: Person, projectId?: string) =>
      asPerson(server.db, { userId: person.me.person.id, projectId }, (tx) =>
        tx.execute(sql`update memberships set role = 'owner' where workspace_id = ${id}`),
      );
    expect((await as(plain)).rowCount).toBe(0);
    await expect(as(admin)).rejects.toThrow();
    // Not even for the owner, when the request came with a token.
    expect((await as(owner, owner.project.id)).rowCount).toBe(0);
  });
});

describe("deleting a report", () => {
  test("the reporter or an admin can, and then nothing of it is left to see", async () => {
    const { owner, admin, plain, id } = await team();
    await api.updateMember(id, admin.me.person.id, { role: "member" }, { client: owner.client });
    const other = admin;
    const projectId = owner.project.id;
    const clientId = crypto.randomUUID();
    const { report, capture_id } = await newReport(plain.client, projectId, {
      client_id: clientId,
    });
    expect(await errorOf(api.deleteReport(report.id, { client: other.client }))).toBe(
      "not_allowed",
    );
    await api.deleteReport(report.id, { client: plain.client });
    const calls = [
      api.getReport(report.id, undefined, { client: owner.client }),
      api.getHistory(report.id, { client: owner.client }),
      api.listLogs(capture_id, undefined, { client: owner.client }),
      api.actOnReport(report.id, { action: "accept" }, { client: owner.client }),
      api.deleteReport(report.id, { client: owner.client }),
    ];
    expect(new Set(await Promise.all(calls.map(errorOf)))).toEqual(new Set(["not_found"]));
    // The extension may repeat an upload that it thinks has failed.
    expect(await errorOf(newReport(plain.client, projectId, { client_id: clientId }))).toBe(
      "invalid_request",
    );
    const second = await newReport(plain.client, projectId);
    await api.deleteReport(second.report.id, { client: owner.client });
  });

  test("a file that is added during the deletion is refused", async () => {
    const owner = await someone("owner");
    const { report } = await newReport(owner.client, owner.project.id);
    const files = [{ kind: "screenshot" as const, media_type: "image/png" as const, bytes: 1 }];
    const { answer } = await asPerson(server.db, { userId: owner.me.person.id }, async (tx) => {
      await tx.execute(sql`select app.delete_report(${report.id})`);
      const early = errorOf(api.addFiles(report.id, { files }, { client: owner.client }));
      await Bun.sleep(300);
      return { answer: early };
    });
    expect(await answer).toBe("not_found");
  });

  test("no token can, not even the reporter's", async () => {
    const owner = await someone("owner");
    const token = await server.tokenFor(owner.client, owner.project.id, [
      "reports:read",
      "reports:create",
      "reports:work",
    ]);
    const { report } = await newReport(token, owner.project.id);
    expect(await errorOf(api.deleteReport(report.id, { client: token }))).toBe("not_allowed");
  });
});
