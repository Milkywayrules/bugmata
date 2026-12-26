import {
  acceptInvitation,
  declineInvitation,
  type ReceivedInvitation,
} from "@bugmata/contract/client";
import { MAX_NAME } from "@bugmata/contract/rules";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@bugmata/ui/alert";
import { Button } from "@bugmata/ui/button";
import { Card, CardContent } from "@bugmata/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@bugmata/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@bugmata/ui/field";
import { Input } from "@bugmata/ui/input";
import { toast } from "@bugmata/ui/toast";
import { useRef, useState } from "react";
import { describeRole, roleText } from "../../components/roles.tsx";
import { formatWhen } from "../../components/when.tsx";
import { saveName } from "../../lib/auth.ts";
import { useKeepFocus } from "../../lib/keep-focus.ts";
import { meQuery, receivedQuery } from "../../lib/queries.ts";
import { useAction } from "../../lib/action.ts";

/** The mail of an invitation leads here. Its address is in apps/api. */
export const Route = createFileRoute("/_app/invitations")({
  loader: ({ context }) => context.queryClient.fetchQuery({ ...receivedQuery, staleTime: 0 }),
  head: () => ({ meta: [{ title: "Invitations · bugmata" }] }),
  component: Invitations,
});

function Invitations() {
  const { me } = Route.useRouteContext();
  const { invitations } = useSuspenseQuery(receivedQuery).data;
  const client = useQueryClient();
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const keepFocus = useKeepFocus(heading);
  const isNameless = !me.person.name;

  const answer = useAction({
    mutationFn: async ({ id, accept }: { id: string; accept: boolean }) => {
      if (!accept) {
        await declineInvitation(id);
        return undefined;
      }
      // A team can't tell people without a name apart.
      if (isNameless) await saveName(name);
      return (await acceptInvitation(id)).workspace_id;
    },
    onSuccess: async (workspaceId) => {
      if (!workspaceId) {
        toast.add({ title: "Invitation declined" });
        return;
      }
      toast.add({ title: "You're on the team now" });
      // This never fails. Without an answer the next page asks again, and says so.
      await client.invalidateQueries({ queryKey: meQuery.queryKey });
      const joined = client
        .getQueryData(meQuery.queryKey)
        ?.workspaces.find(({ id }) => id === workspaceId);
      const project = joined?.projects[0];
      await (project
        ? router.navigate({ to: "/projects/$projectId", params: { projectId: project.id } })
        : router.navigate({ to: "/team/$workspaceId", params: { workspaceId } }));
      document.querySelector<HTMLElement>("#main")?.focus();
    },
    // Also after a refusal, because the invitation may be gone.
    onSettled: () => client.invalidateQueries({ queryKey: receivedQuery.queryKey }),
  });
  const respond = (id: string, accept: boolean) => {
    if (answer.isPending) return;
    if (accept && isNameless && !nameField.current?.reportValidity()) return;
    answer.mutate({ id, accept });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6" onFocus={keepFocus}>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">
        Invitations
      </h1>
      {answer.isError && (
        <Alert variant="destructive">
          <AlertTitle>That didn't work</AlertTitle>
          <AlertDescription>{answer.error.message}</AlertDescription>
        </Alert>
      )}
      {invitations.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No invitations</EmptyTitle>
            <EmptyDescription>
              You're signed in as {me.person.email}. If the invitation went to another address, sign
              in with that one.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          {isNameless && (
            <Field>
              <FieldLabel htmlFor="name">Your name</FieldLabel>
              <Input
                ref={nameField}
                id="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_NAME}
                required
                pattern=".*\S.*"
                title="Type your name"
                autoComplete="name"
                aria-describedby="name-help"
              />
              <FieldDescription id="name-help">
                Your new team sees it, so they know who you are. Its owners and admins also see your
                email address.
              </FieldDescription>
            </Field>
          )}
          <ul aria-label="Invitations" className="space-y-4">
            {invitations.map((invitation) => (
              <li key={invitation.id}>
                <Received invitation={invitation} pending={answer.isPending} respond={respond} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Received({
  invitation: { id, role, is_qa, expires_at, untrusted },
  pending,
  respond,
}: {
  invitation: ReceivedInvitation;
  pending: boolean;
  respond: (id: string, accept: boolean) => void;
}) {
  const { workspace, invited_by } = untrusted;
  // Anyone can choose a name, so each one stands alone and never inside our own words.
  const facts = [
    ["From", invited_by.email],
    ["Name they chose", invited_by.name || "None"],
    ["Workspace name they chose", workspace],
    ["You would be", describeRole({ role, is_qa })],
    ["Works until", formatWhen(expires_at)],
  ] as const;
  return (
    <Card>
      <CardContent className="space-y-4">
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mb-2 font-medium wrap-anywhere sm:mb-0">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          {roleText[role].may} The team sees your name and what you report there. Owners and admins
          also see your email address. <strong>Only accept if you know this email address.</strong>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={pending}
            focusableWhenDisabled
            aria-label={`Accept the invitation from ${invited_by.email}`}
            onClick={() => respond(id, true)}
          >
            Accept
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            focusableWhenDisabled
            aria-label={`Decline the invitation from ${invited_by.email}`}
            onClick={() => respond(id, false)}
          >
            Decline
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
