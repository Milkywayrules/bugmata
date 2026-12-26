import {
  ApiError,
  createInvitation,
  InvitedRole,
  type Member,
  removeMember,
  renameWorkspace,
  revokeInvitation,
  updateMember,
  WorkspaceRole,
} from "@bugmata/contract/client";
import { FIRST_WORKSPACE_NAME, MAX_EMAIL, MAX_NAME } from "@bugmata/contract/rules";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@bugmata/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@bugmata/ui/alert-dialog";
import { Button } from "@bugmata/ui/button";
import { Card, CardContent } from "@bugmata/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@bugmata/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@bugmata/ui/field";
import { Input } from "@bugmata/ui/input";
import { toast } from "@bugmata/ui/toast";
import { useEffect, type ReactNode, useRef, useState } from "react";
import { CopyButton } from "../../components/copy-button.tsx";
import { namesIn } from "../../components/report-view.tsx";
import { describeRole, RoleFields } from "../../components/roles.tsx";
import { formatWhen } from "../../components/when.tsx";
import { useKeepFocus } from "../../lib/keep-focus.ts";
import { invitationsQuery, membersQuery, meQuery } from "../../lib/queries.ts";
import { useAction } from "../../lib/action.ts";

export const Route = createFileRoute("/_app/team/$workspaceId")({
  beforeLoad: ({ context, params }) => {
    const workspace = context.me.workspaces.find(({ id }) => id === params.workspaceId);
    if (!workspace) throw notFound();
    return { workspace };
  },
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(membersQuery(params.workspaceId)),
  head: ({ match }) => ({
    meta: [{ title: `Team of ${match.context.workspace.name} · bugmata` }],
  }),
  component: Team,
});

function Team() {
  const { workspace, me } = Route.useRouteContext();
  const mayInvite = workspace.role !== "member";
  const heading = useRef<HTMLHeadingElement>(null);
  const keepFocus = useKeepFocus(heading);
  return (
    <div className="mx-auto max-w-2xl space-y-10" onFocus={keepFocus}>
      <header className="space-y-2">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-3xl leading-tight font-bold wrap-anywhere outline-none"
        >
          Team of <bdi>{workspace.name}</bdi>
        </h1>
        {!me.person.name && (
          <p>
            Your team can't see who you are yet.{" "}
            <Link to="/settings" className="text-link underline">
              Add your name
            </Link>
          </p>
        )}
      </header>
      <Members key={workspace.id} />
      {mayInvite && <Invite key={`${workspace.id} invite`} />}
      {mayInvite && <Rename key={`${workspace.id} rename`} />}
    </div>
  );
}

/** The forms in a dialog. It stays open until the server has answered. */
const IN_DIALOG = ["team-dialog"];

/**
 * Asks for everything on this page again, and never fails. A refusal needs it too,
 * because it often means that somebody else was faster.
 */
function useRefresh() {
  const client = useQueryClient();
  const router = useRouter();
  const { workspace } = Route.useRouteContext();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["members", workspace.id] }),
      client.invalidateQueries({ queryKey: ["invitations", workspace.id] }),
      client.invalidateQueries({ queryKey: meQuery.queryKey }),
    ]);
    // Without a connection, this would put an error in place of the page and lose
    // what the person typed.
    if (client.getQueryState(meQuery.queryKey)?.status === "error") return;
    await router.invalidate();
  };
}

function Members() {
  const { workspace, me } = Route.useRouteContext();
  const client = useQueryClient();
  const answer = useSuspenseQuery(membersQuery(workspace.id)).data;
  // Only owners and admins get addresses. After a change of role, the old list stays
  // on the page until the new one is here, so that nobody loses what they typed.
  const maySeeAddresses = workspace.role !== "member";
  const shown = (member: Member) => (maySeeAddresses ? member : { ...member, email: null });
  const members = answer.members.map(shown);
  const isOld = maySeeAddresses && answer.members.some(({ email }) => email === null);
  useEffect(() => {
    if (isOld) void client.invalidateQueries({ queryKey: membersQuery(workspace.id).queryKey });
  }, [isOld, client, workspace.id]);
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<{
    what: "change" | "remove";
    member: Member;
    /** From when it opened. The person may be gone from the list by now. */
    name: string;
    opener: HTMLElement;
  }>();
  const nameOf = namesIn(members, me.person.id);
  /**
   * The server decides. This only hides what it would refuse, and what nobody
   * should do to a mere name.
   */
  const mayManage = ({ id, role, email }: Member) =>
    (id === me.person.id || email !== null) &&
    (workspace.role === "owner" || (workspace.role === "admin" && role === "member"));
  const ask = (what: "change" | "remove", member: Member, opener: HTMLElement) =>
    setOpen({ what, member, name: nameOf(member.id, what === "change"), opener });
  const keepFocus = useKeepFocus(heading);
  const close = () => setOpen(undefined);
  const dismiss = (isOpen: boolean) => {
    if (!isOpen && client.isMutating({ mutationKey: IN_DIALOG }) === 0) close();
  };
  // The button goes away with its person, or with the right to use it.
  const focusAfter = () => (open?.opener.isConnected ? open.opener : heading.current);
  return (
    <div onFocus={keepFocus}>
      <section aria-labelledby="people" className="space-y-3">
        <h2 ref={heading} id="people" tabIndex={-1} className="text-xl font-bold outline-none">
          People
        </h2>
        <ul aria-labelledby="people" className="divide-y rounded-lg border">
          {members.map((member) => {
            const isMe = member.id === me.person.id;
            const name = nameOf(member.id, true);
            return (
              <li key={member.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-48 flex-1">
                  <p className="font-medium wrap-anywhere">
                    <bdi>{name}</bdi>
                  </p>
                  {/* Anyone can choose any name, so the address shows who it is. */}
                  {member.email && (
                    <p className="text-sm wrap-anywhere">Signs in as {member.email}</p>
                  )}
                  <p className="text-muted-foreground text-sm">{describeRole(member)}</p>
                </div>
                {mayManage(member) && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Change role: ${name}`}
                    onClick={(event) => ask("change", member, event.currentTarget)}
                  >
                    Change role
                  </Button>
                )}
                {(isMe || mayManage(member)) && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={isMe ? undefined : `Remove: ${name}`}
                    onClick={(event) => ask("remove", member, event.currentTarget)}
                  >
                    {isMe ? "Leave" : "Remove"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        <Dialog open={open?.what === "change"} onOpenChange={dismiss}>
          {open?.what === "change" && (
            <ChangeRole
              member={shown(open.member)}
              close={close}
              focusAfter={focusAfter}
              name={open.name}
            />
          )}
        </Dialog>
        <AlertDialog open={open?.what === "remove"} onOpenChange={dismiss}>
          {open?.what === "remove" && (
            <Remove
              member={shown(open.member)}
              close={close}
              focusAfter={focusAfter}
              name={open.name}
            />
          )}
        </AlertDialog>
      </section>
    </div>
  );
}

interface AboutMember {
  member: Member;
  name: string;
  close: () => void;
  focusAfter: () => HTMLElement | null;
}

function ChangeRole({ member, name, close, focusAfter }: AboutMember) {
  const { workspace, me } = Route.useRouteContext();
  const refresh = useRefresh();
  const [value, setValue] = useState({ role: member.role, is_qa: member.is_qa });
  const isMe = member.id === me.person.id;
  const save = useAction({
    mutationKey: IN_DIALOG,
    // Only what this person changed. The rest may be old by now, and sending it
    // would undo what another owner did meanwhile.
    mutationFn: () =>
      updateMember(workspace.id, member.id, {
        ...(value.role !== member.role && { role: value.role }),
        ...(value.is_qa !== member.is_qa && { is_qa: value.is_qa }),
      }),
    onSettled: async (_, error) => {
      await refresh();
      if (error) return;
      close();
      toast.add({ title: "Role changed" });
    },
  });
  return (
    <DialogContent finalFocus={focusAfter}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (save.isPending) return;
          if (value.role === member.role && value.is_qa === member.is_qa) close();
          else save.mutate();
        }}
      >
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">
            Change role: <bdi>{name}</bdi>
          </DialogTitle>
          {member.email && <p className="wrap-anywhere">Signs in as {member.email}</p>}
        </DialogHeader>
        <RoleFields
          roles={workspace.role === "owner" ? Object.values(WorkspaceRole) : ["member"]}
          value={value}
          onChange={setValue}
        />
        {!isMe && value.role === "owner" && member.role !== "owner" && (
          <p className="font-medium">They can then change your role or remove you.</p>
        )}
        {isMe && value.role !== "owner" && member.role === "owner" && (
          <p className="font-medium">You can't undo this yourself. Another owner has to.</p>
        )}
        <Failed error={save.error} />
        <DialogFooter>
          <Button type="submit" disabled={save.isPending} focusableWhenDisabled>
            Save
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function Remove({ member, name, close, focusAfter }: AboutMember) {
  const { workspace, me } = Route.useRouteContext();
  const refresh = useRefresh();
  const router = useRouter();
  const client = useQueryClient();
  const isMe = member.id === me.person.id;
  const remove = useAction({
    mutationKey: IN_DIALOG,
    mutationFn: () => removeMember(workspace.id, member.id),
    onSettled: async (_, error) => {
      if (error) return refresh();
      toast.add({ title: isMe ? "You left the workspace" : "Removed from the workspace" });
      if (!isMe) {
        await refresh();
        close();
        return;
      }
      // Without an answer the next page asks again, and says so.
      await client.invalidateQueries({ queryKey: meQuery.queryKey });
      await router.navigate({ to: "/" });
      document.querySelector<HTMLElement>("#main")?.focus();
    },
  });
  return (
    <AlertDialogContent finalFocus={focusAfter}>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">
          {isMe ? "Leave" : "Remove"} <bdi>{isMe ? workspace.name : name}</bdi>?
        </AlertDialogTitle>
        {!isMe && member.email && <p className="wrap-anywhere">Signs in as {member.email}</p>}
        <AlertDialogDescription>
          {isMe
            ? "You'll lose access to its projects and reports, and your extension and command line tool stop working there. To come back, you need a new invitation."
            : "They'll lose access to all projects here, and their extension and command line tool stop working. Their reports stay, and you can invite them again."}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <Failed error={remove.error} />
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button
          variant="destructive"
          disabled={remove.isPending}
          focusableWhenDisabled
          onClick={() => remove.mutate()}
        >
          {isMe ? "Leave" : "Remove"}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

/** The form may be gone after a refusal, so this can't stand inside it. */
const isRefusal = (error: Error | null) =>
  error instanceof ApiError && error.code === "not_allowed";
const tellRefusal = (error: Error) => {
  if (!isRefusal(error)) return;
  toast.add({ title: "That didn't work", description: error.message, priority: "high" });
};

function Invite() {
  const { workspace, me } = Route.useRouteContext();
  const refresh = useRefresh();
  const heading = useRef<HTMLHeadingElement>(null);
  const keepFocus = useKeepFocus(heading);
  const waiting = useQuery(invitationsQuery(workspace.id));
  const [email, setEmail] = useState("");
  const [value, setValue] = useState<{ role: InvitedRole; is_qa: boolean }>({
    role: "member",
    is_qa: false,
  });
  const [workspaceName, setWorkspaceName] = useState("");
  const isUnnamed = workspace.name === FIRST_WORKSPACE_NAME;
  const invite = useAction({
    mutationFn: async (to: string) => {
      if (isUnnamed) {
        const name = workspaceName.replace(/\s+/g, " ").trim();
        if (!name || name === FIRST_WORKSPACE_NAME) {
          throw new Error("Give the workspace its own name first, such as your team's name.");
        }
        await renameWorkspace(workspace.id, { name });
      }
      // This person may have been an owner when they picked the role.
      const role = workspace.role === "owner" ? value.role : "member";
      return createInvitation(workspace.id, { email: to, role, is_qa: value.is_qa });
    },
    onSuccess: ({ email: address, email_sent }, to) => {
      // They may already type the next one.
      setEmail((now) => (now === to ? "" : now));
      setValue({ role: "member", is_qa: false });
      if (email_sent) toast.add({ title: "Invitation sent", description: address });
    },
    onError: tellRefusal,
    onSettled: refresh,
  });
  const revoke = useAction({
    mutationFn: (id: string) => revokeInvitation(workspace.id, id),
    onSuccess: () => toast.add({ title: "Invitation canceled" }),
    onError: (error) =>
      toast.add({ title: "That didn't work", description: error.message, priority: "high" }),
    onSettled: refresh,
  });
  const page = new URL("/invitations", location.origin).href;
  // After a refusal, this person may not see them any more.
  const invitations = waiting.isError ? [] : (waiting.data?.invitations ?? []);
  // Not once it is taken back or answered.
  const unsent =
    invite.data?.email_sent === false &&
    (waiting.isError
      ? !revoke.isSuccess || revoke.variables !== invite.data.id
      : invitations.some(({ id }) => id === invite.data?.id))
      ? invite.data
      : undefined;
  return (
    <div onFocus={keepFocus}>
      <section aria-labelledby="invite" className="space-y-3">
        <h2 ref={heading} id="invite" tabIndex={-1} className="text-xl font-bold outline-none">
          Invite someone
        </h2>
        <Card>
          <CardContent>
            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (!invite.isPending) invite.mutate(email);
              }}
            >
              {isUnnamed && (
                <Field>
                  <FieldLabel htmlFor="invite-workspace">Name of this workspace</FieldLabel>
                  <Input
                    id="invite-workspace"
                    value={workspaceName}
                    onChange={(event) => setWorkspaceName(event.target.value)}
                    maxLength={MAX_NAME}
                    required
                    autoComplete="organization"
                    aria-describedby="invite-workspace-help"
                  />
                  <FieldDescription id="invite-workspace-help">
                    Your team or company, for example. Theirs is called “{FIRST_WORKSPACE_NAME}”
                    too, so they couldn't tell the two apart.
                  </FieldDescription>
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="invite-email">Email</FieldLabel>
                <Input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={MAX_EMAIL}
                  required
                  autoComplete="off"
                  aria-describedby="invite-help"
                />
                <FieldDescription id="invite-help">
                  They have to sign in with exactly this address. They see your address
                  {me.person.name && " and name"}.
                </FieldDescription>
              </Field>
              <RoleFields
                roles={workspace.role === "owner" ? Object.values(InvitedRole) : ["member"]}
                value={value}
                onChange={setValue}
              />
              <div className="text-sm">
                <p>They'll see every project in this workspace, with all its reports:</p>
                <ul className="list-disc pl-5 wrap-anywhere">
                  {workspace.projects.map(({ id, name }) => (
                    <li key={id}>{name}</li>
                  ))}
                </ul>
              </div>
              <Failed error={isRefusal(invite.error) ? null : invite.error} />
              <Button type="submit" disabled={invite.isPending} focusableWhenDisabled>
                {invite.isPending ? "Sending…" : "Invite"}
              </Button>
            </form>
          </CardContent>
        </Card>
        <div aria-live="polite">
          {unsent && (
            <Alert>
              <AlertTitle>The email didn't go out</AlertTitle>
              <AlertDescription>
                <p className="wrap-anywhere">
                  The invitation works anyway. Ask {unsent.email} to sign in with that address here:{" "}
                  <span className="font-mono">{page}</span>
                </p>
                <CopyButton text={page}>Copy the address</CopyButton>
              </AlertDescription>
            </Alert>
          )}
        </div>
        {waiting.isError && <Failed error={waiting.error} />}
        {invitations.length > 0 && (
          <>
            <h3 id="waiting" className="pt-2 font-bold">
              Waiting for an answer
            </h3>
            <ul aria-labelledby="waiting" className="divide-y rounded-lg border">
              {invitations.map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                >
                  <div className="min-w-48 flex-1">
                    <p className="font-medium wrap-anywhere">{invitation.email}</p>
                    <p className="text-muted-foreground text-sm">
                      {describeRole(invitation)}. Works until {formatWhen(invitation.expires_at)}
                    </p>
                  </div>
                  {(workspace.role === "owner" || invitation.role === "member") && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revoke.isPending}
                      focusableWhenDisabled
                      aria-label={`Cancel invitation for ${invitation.email}`}
                      onClick={() => revoke.mutate(invitation.id)}
                    >
                      Cancel invitation
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function Rename() {
  const { workspace } = Route.useRouteContext();
  const refresh = useRefresh();
  const [typed, setTyped] = useState<string>();
  const name = typed ?? workspace.name;
  const rename = useAction({
    mutationFn: () => renameWorkspace(workspace.id, { name }),
    onError: tellRefusal,
    onSettled: async (_, error) => {
      await refresh();
      if (error) return;
      setTyped(undefined);
      toast.add({ title: "Workspace renamed" });
    },
  });
  return (
    <section aria-labelledby="rename" className="space-y-3">
      <h2 id="rename" className="text-xl font-bold">
        Workspace name
      </h2>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          // Untouched, it may be older than what another admin chose.
          if (!rename.isPending && typed !== undefined) rename.mutate();
        }}
      >
        <Field>
          <FieldLabel htmlFor="workspace-name" className="sr-only">
            Workspace name
          </FieldLabel>
          <Input
            id="workspace-name"
            value={name}
            onChange={(event) => setTyped(event.target.value)}
            maxLength={MAX_NAME}
            required
            autoComplete="off"
          />
        </Field>
        <Failed error={isRefusal(rename.error) ? null : rename.error} />
        <Button type="submit" variant="outline" disabled={rename.isPending} focusableWhenDisabled>
          Rename
        </Button>
      </form>
    </section>
  );
}

function Failed({ error }: { error: Error | null }): ReactNode {
  return (
    error && (
      <Alert variant="destructive">
        <AlertTitle>That didn't work</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    )
  );
}
