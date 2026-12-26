import { type AccessToken, createToken, revokeToken, TokenScope } from "@bugmata/contract/client";
import { MAX_NAME, MAX_TOKEN_DAYS, TOKEN_DAYS } from "@bugmata/contract/rules";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@bugmata/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@bugmata/ui/field";
import { Input } from "@bugmata/ui/input";
import { toast } from "@bugmata/ui/toast";
import { useRef, useState } from "react";
import { CopyButton } from "../../components/copy-button.tsx";
import { ProjectPicker, stillChosen } from "../../components/project-picker.tsx";
import { formatWhen } from "../../components/when.tsx";
import { useKeepFocus } from "../../lib/keep-focus.ts";
import { connectionsQuery } from "../../lib/queries.ts";
import { useAction } from "../../lib/action.ts";

export const Route = createFileRoute("/_app/connections")({
  beforeLoad: ({ context }) => ({
    projects: context.me.workspaces.flatMap((workspace) => workspace.projects),
  }),
  // It never fails, because the page itself says what did not load.
  loader: ({ context }) =>
    Promise.all(
      context.projects.map(({ id }) => context.queryClient.prefetchQuery(connectionsQuery(id))),
    ),
  head: () => ({ meta: [{ title: "Connections · bugmata" }] }),
  component: Connections,
});

const MAY: Record<TokenScope, string> = {
  "reports:read": "reads reports",
  "reports:create": "sends reports",
  "reports:work": "takes and assigns reports, and hands over fixes",
};
const describe = (scopes: readonly TokenScope[]) => {
  const all = scopes.map((scope) => MAY[scope]).join(", ");
  return `${all[0]?.toUpperCase()}${all.slice(1)}`;
};

type Connection = AccessToken & { project: { id: string; name: string; workspace_id: string } };
/** A token that was just made. Only this page holds its secret, and only while it is open. */
type NewToken = AccessToken & { secret: string };

const ENDING = ["end-connection"];

function Connections() {
  const { me, projects } = Route.useRouteContext();
  // One question for each project. So a new project, or one that fails, takes nothing off the page.
  const answers = useQueries({ queries: projects.map(({ id }) => connectionsQuery(id)) });
  const connections: Connection[] = projects.flatMap((project, index) =>
    (answers[index]?.data?.tokens ?? []).map((token) => ({ ...token, project })),
  );
  const missing = projects.filter((_, index) => answers[index]?.data === undefined);
  const isLoading = answers.some(({ isPending, isFetching }) => isPending && isFetching);
  const heading = useRef<HTMLHeadingElement>(null);
  const keepFocus = useKeepFocus(heading);
  const [ending, setEnding] = useState<{ connection: Connection; opener: HTMLElement }>();
  const [made, setMade] = useState<NewToken[]>([]);
  /** Says that a token is there, without reading the secret aloud. */
  const [ready, setReady] = useState<NewToken>();
  const forget = (id: string) => {
    setMade((now) => now.filter((token) => token.id !== id));
    setReady(undefined);
  };
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["connections"] });
  const end = useAction({
    mutationKey: ENDING,
    mutationFn: ({ project, id }: Connection) => revokeToken(project.id, id),
    onSettled: async (_, error, { id, name, project }) => {
      if (!error) {
        forget(id);
        // Also when the list can't load right after it.
        client.setQueryData(connectionsQuery(project.id).queryKey, (old) =>
          old ? { ...old, tokens: old.tokens.filter((token) => token.id !== id) } : old,
        );
      }
      await refresh();
      if (error) return;
      setEnding(undefined);
      toast.add({ title: `Connection ended: ${name}` });
    },
  });
  const workspaceOf = (id: string) => me.workspaces.find((workspace) => workspace.id === id)?.name;
  return (
    <div className="mx-auto max-w-2xl space-y-10" onFocus={keepFocus}>
      <div className="space-y-4">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">
          Connections
        </h1>
        <p>These programs work in your name. End any that you don't know or no longer use.</p>
        {missing.length > 0 && !isLoading && (
          <Alert variant="destructive">
            <AlertTitle>This list is incomplete</AlertTitle>
            <AlertDescription className="space-y-3">
              <p className="wrap-anywhere">
                We couldn't load the connections of {missing.map(({ name }) => name).join(", ")}.
              </p>
              <Button variant="outline" size="sm" onClick={() => void refresh()}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <output className="block empty:sr-only">{isLoading && "Loading the connections…"}</output>
        {connections.length === 0 && missing.length === 0 && (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Nothing is connected</EmptyTitle>
              <EmptyDescription>
                The extension and the command line tool show up here once you connect them.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {connections.length > 0 && (
          <ul aria-label="Connections" className="divide-y rounded-lg border">
            {connections.map((connection) => (
              <li
                key={connection.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-48 flex-1 space-y-1">
                  <p className="font-medium wrap-anywhere">
                    <bdi>{connection.name}</bdi>
                  </p>
                  <p className="text-sm wrap-anywhere">
                    <bdi>{connection.project.name}</bdi> in{" "}
                    <bdi>{workspaceOf(connection.project.workspace_id)}</bdi>
                  </p>
                  <p className="text-muted-foreground text-sm">{describe(connection.scopes)}</p>
                  <p className="text-muted-foreground text-sm">
                    Connected {formatWhen(connection.created_at)}.{" "}
                    {connection.last_used_at
                      ? `Last used ${formatWhen(connection.last_used_at)}`
                      : "Never used"}
                    . {new Date(connection.expires_at) > new Date() ? "Ends" : "Ended"}{" "}
                    {formatWhen(connection.expires_at)}.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`End the connection: ${connection.name}`}
                  onClick={(event) => {
                    end.reset();
                    setEnding({ connection, opener: event.currentTarget });
                  }}
                >
                  End
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {projects.length > 0 && (
        <MakeToken
          onMade={(token) => {
            setMade((now) => [token, ...now]);
            setReady(token);
            void refresh();
          }}
        />
      )}
      <div aria-live="polite" className="sr-only">
        {ready && <p key={ready.id}>The token “{ready.name}” is ready. Copy it below.</p>}
      </div>
      {made.map((token) => (
        <Secret key={token.id} token={token} onDone={() => forget(token.id)} />
      ))}
      <AlertDialog
        open={ending !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen && client.isMutating({ mutationKey: ENDING }) === 0) setEnding(undefined);
        }}
      >
        {ending && (
          <AlertDialogContent
            finalFocus={() => (ending.opener.isConnected ? ending.opener : heading.current)}
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                End <bdi>{ending.connection.name}</bdi>?
              </AlertDialogTitle>
              <AlertDialogDescription>
                It stops working right away. You can connect again any time.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {end.isError && (
              <Alert variant="destructive">
                <AlertTitle>That didn't work</AlertTitle>
                <AlertDescription>{end.error.message}</AlertDescription>
              </Alert>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={end.isPending}
                focusableWhenDisabled
                onClick={() => end.mutate(ending.connection)}
              >
                End connection
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  );
}

/** For places without a browser. The names of the variables are in packages/cli. */
function MakeToken({ onMade }: { onMade: (token: NewToken) => void }) {
  const { me } = Route.useRouteContext();
  const [name, setName] = useState("");
  const [picked, setProjectId] = useState("");
  const [days, setDays] = useState(String(TOKEN_DAYS));
  const projectId = stillChosen(
    me.workspaces.flatMap(({ projects }) => projects),
    picked,
  );
  const make = useAction({
    mutationFn: () =>
      createToken(projectId, {
        name,
        // The same as the command line tool gets when it signs in.
        scopes: [TokenScope["reports:read"], TokenScope["reports:work"]],
        expires_in_days: Number(days),
      }),
    onSuccess: ({ token, secret }) => {
      setName("");
      onMade({ ...token, secret });
      // The page keeps the only copy.
      make.reset();
    },
    gcTime: 0,
  });
  return (
    <section aria-labelledby="new-token" className="space-y-3">
      <h2 id="new-token" className="text-xl font-bold">
        Make a token for CI or a cloud session
      </h2>
      <p>
        On a computer with a browser, run <code>bugmata sign-in</code> instead.
      </p>
      <Card>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!make.isPending) make.mutate();
            }}
          >
            <Field>
              <FieldLabel htmlFor="token-name">Where will you use it?</FieldLabel>
              <Input
                id="token-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_NAME}
                required
                pattern=".*\S.*"
                title="Type a name for it"
                autoComplete="off"
                placeholder="CI of our shop"
              />
            </Field>
            <ProjectPicker workspaces={me.workspaces} value={projectId} onChange={setProjectId} />
            <Field>
              <FieldLabel htmlFor="token-days">Days until it ends</FieldLabel>
              <Input
                id="token-days"
                type="number"
                min={1}
                max={MAX_TOKEN_DAYS}
                value={days}
                onChange={(event) => setDays(event.target.value)}
                required
                aria-describedby="token-help"
              />
              <FieldDescription id="token-help">
                Whoever has the token can read the reports of this project with their recordings,
                take them, assign them and hand over fixes, in your name. They also see your name
                and email address. It can never confirm a fix.
              </FieldDescription>
            </Field>
            {make.isError && (
              <Alert variant="destructive">
                <AlertTitle>That didn't work</AlertTitle>
                <AlertDescription>{make.error.message}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={make.isPending} focusableWhenDisabled>
              Make token
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}

function Secret({ token, onDone }: { token: NewToken; onDone: () => void }) {
  const lines = [
    ["BUGMATA_SERVER", location.origin],
    ["BUGMATA_TOKEN", token.secret],
  ] as const;
  return (
    <section aria-label={`Token: ${token.name}`} className="space-y-3 rounded-lg border p-4">
      <h2 className="font-bold wrap-anywhere">
        Copy the token “<bdi>{token.name}</bdi>” now. You can't see it again.
      </h2>
      <p>Keep both as secrets in your CI or cloud session, never in a file in your code.</p>
      {lines.map(([variable, value]) => (
        <div key={variable} className="space-y-2">
          <p className="font-mono wrap-anywhere">
            {variable}={value}
          </p>
          <CopyButton text={value}>Copy {variable}</CopyButton>
        </div>
      ))}
      <Button onClick={onDone}>Done, I saved it</Button>
    </section>
  );
}
