import {
  createInvitation,
  InvitedRole,
  type Member,
  removeMember,
  renameWorkspace,
  revokeInvitation,
  updateMember,
  WorkspaceRole,
} from "@usetarsee/contract/client";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@usetarsee/ui/alert-dialog";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent } from "@usetarsee/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@usetarsee/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { toast } from "@usetarsee/ui/toast";
import { type ReactNode, useRef, useState } from "react";
import { CopyButton } from "../../components/copy-button.tsx";
import { namesIn } from "../../components/report-view.tsx";
import { describeRole, RoleFields } from "../../components/roles.tsx";
import { formatWhen } from "../../components/when.tsx";
import { invitationsQuery, membersQuery, meQuery } from "../../lib/queries.ts";

export const Route = createFileRoute("/_app/team/$workspaceId")({
  beforeLoad: ({ context, params }) => {
    const workspace = context.me.workspaces.find(({ id }) => id === params.workspaceId);
    if (!workspace) throw notFound();
    return { workspace };
  },
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(membersQuery(params.workspaceId)),
  head: ({ match }) => ({
    meta: [{ title: `Team of ${match.context.workspace.name} · usetarsee` }],
  }),
  component: Team,
});

function Team() {
  const { workspace, me } = Route.useRouteContext();
  const mayInvite = workspace.role !== "member";
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <header className="space-y-2">
        <h1 className="text-3xl leading-tight font-bold wrap-anywhere">Team of {workspace.name}</h1>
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

/** Everything on this page depends on what the person may do, and that can change here. */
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
    await router.invalidate();
  };
}

function Members() {
  const { workspace, me } = Route.useRouteContext();
  const { members } = useSuspenseQuery(membersQuery(workspace.id)).data;
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<{
    what: "change" | "remove";
    member: Member;
    opener: HTMLElement;
  }>();
  const nameOf = namesIn(members, me.person.id);
  /** The server decides. This only hides what it would refuse. */
  const mayManage = ({ role }: Member) =>
    workspace.role === "owner" || (workspace.role === "admin" && role === "member");
  const ask = (what: "change" | "remove", member: Member, opener: HTMLElement) =>
    setOpen({ what, member, opener });
  const close = () => setOpen(undefined);
  // The button goes away with its person, or with the right to use it.
  const focusAfter = () => (open?.opener.isConnected ? open.opener : heading.current);
  return (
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
      <Dialog open={open?.what === "change"} onOpenChange={(isOpen) => !isOpen && close()}>
        {open?.what === "change" && (
          <ChangeRole
            member={open.member}
            close={close}
            focusAfter={focusAfter}
            name={nameOf(open.member.id, true)}
          />
        )}
      </Dialog>
      <AlertDialog open={open?.what === "remove"} onOpenChange={(isOpen) => !isOpen && close()}>
        {open?.what === "remove" && (
          <Remove
            member={open.member}
            close={close}
            focusAfter={focusAfter}
            name={nameOf(open.member.id)}
          />
        )}
      </AlertDialog>
    </section>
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
  const save = useMutation({
    mutationFn: () => updateMember(workspace.id, member.id, value),
    onSuccess: async () => {
      await refresh();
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
          if (!save.isPending) save.mutate();
        }}
      >
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">Change role: {name}</DialogTitle>
        </DialogHeader>
        <RoleFields
          roles={workspace.role === "owner" ? Object.values(WorkspaceRole) : ["member"]}
          value={value}
          onChange={setValue}
        />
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
  const remove = useMutation({
    mutationFn: () => removeMember(workspace.id, member.id),
    onSuccess: async () => {
      toast.add({ title: isMe ? "You left the workspace" : "Removed from the workspace" });
      if (!isMe) {
        await refresh();
        close();
        return;
      }
      // This page is not ours any more, so go before anything asks for it again.
      await client.fetchQuery({ ...meQuery, staleTime: 0 });
      await router.navigate({ to: "/" });
      document.querySelector<HTMLElement>("#main")?.focus();
    },
  });
  return (
    <AlertDialogContent finalFocus={focusAfter}>
      <AlertDialogHeader>
        <AlertDialogTitle className="wrap-anywhere">
          {isMe ? `Leave ${workspace.name}?` : `Remove ${name}?`}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {isMe
            ? "You lose access to its projects and reports, and your extension and command line tool stop working there. Someone has to invite you to come back."
            : "They lose access to all projects here, and their extension and command line tool stop working. Their reports stay. You can invite them again."}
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

function Invite() {
  const { workspace, me } = Route.useRouteContext();
  const client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const waiting = useQuery(invitationsQuery(workspace.id));
  const [email, setEmail] = useState("");
  const [value, setValue] = useState<{ role: InvitedRole; is_qa: boolean }>({
    role: "member",
    is_qa: false,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["invitations", workspace.id] });
  const invite = useMutation({
    mutationFn: () => createInvitation(workspace.id, { email, ...value }),
    onSuccess: async ({ email: address, email_sent }) => {
      setEmail("");
      setValue({ role: "member", is_qa: false });
      if (email_sent) toast.add({ title: "Invitation sent", description: address });
      await refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvitation(workspace.id, id),
    onSuccess: () => {
      toast.add({ title: "Invitation taken back" });
      heading.current?.focus();
    },
    onError: (error) =>
      toast.add({ title: "That did not work", description: error.message, priority: "high" }),
    onSettled: refresh,
  });
  const unsent = invite.data?.email_sent === false ? invite.data : undefined;
  const page = new URL("/invitations", location.origin).href;
  const invitations = waiting.data?.invitations ?? [];
  return (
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
              if (!invite.isPending) invite.mutate();
            }}
          >
            <Field>
              <FieldLabel htmlFor="invite-email">Email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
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
              <p>They will see every project of this workspace and all of its reports:</p>
              <ul className="list-disc pl-5 wrap-anywhere">
                {workspace.projects.map(({ id, name }) => (
                  <li key={id}>{name}</li>
                ))}
              </ul>
            </div>
            <Failed error={invite.error} />
            <Button type="submit" disabled={invite.isPending} focusableWhenDisabled>
              {invite.isPending ? "Sending…" : "Invite"}
            </Button>
          </form>
        </CardContent>
      </Card>
      <div aria-live="polite">
        {unsent && (
          <Alert>
            <AlertTitle>No email went out</AlertTitle>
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
            Not answered yet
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
                    aria-label={`Take back the invitation for ${invitation.email}`}
                    onClick={() => revoke.mutate(invitation.id)}
                  >
                    Take back
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Rename() {
  const { workspace } = Route.useRouteContext();
  const refresh = useRefresh();
  const [name, setName] = useState(workspace.name);
  const rename = useMutation({
    mutationFn: () => renameWorkspace(workspace.id, { name }),
    onSuccess: async (saved) => {
      setName(saved.name);
      await refresh();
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
          if (!rename.isPending) rename.mutate();
        }}
      >
        <Field>
          <FieldLabel htmlFor="workspace-name" className="sr-only">
            Workspace name
          </FieldLabel>
          <Input
            id="workspace-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            autoComplete="off"
          />
        </Field>
        <Failed error={rename.error} />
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
        <AlertTitle>That did not work</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    )
  );
}
