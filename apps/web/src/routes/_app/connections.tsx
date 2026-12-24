import { type AccessToken, createToken, revokeToken, TokenScope } from "@usetarsee/contract/client";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@usetarsee/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { toast } from "@usetarsee/ui/toast";
import { useRef, useState } from "react";
import { CopyButton } from "../../components/copy-button.tsx";
import { ProjectPicker } from "../../components/project-picker.tsx";
import { formatWhen } from "../../components/when.tsx";
import { useKeepFocus } from "../../lib/keep-focus.ts";
import { connectionsQuery } from "../../lib/queries.ts";

export const Route = createFileRoute("/_app/connections")({
  beforeLoad: ({ context }) => ({
    projects: context.me.workspaces.flatMap((workspace) => workspace.projects),
  }),
  loader: ({ context }) => context.queryClient.fetchQuery(connectionsQuery(context.projects)),
  head: () => ({ meta: [{ title: "Connections · usetarsee" }] }),
  component: Connections,
});

const MAY: Record<TokenScope, string> = {
  "reports:read": "reads reports",
  "reports:create": "sends reports",
  "reports:work": "takes reports and hands over fixes",
};
const describe = (scopes: readonly TokenScope[]) => {
  const all = scopes.map((scope) => MAY[scope]).join(", ");
  return `${all[0]?.toUpperCase()}${all.slice(1)}`;
};

type Connection = AccessToken & { project: { id: string; name: string; workspace_id: string } };

function Connections() {
  const { me, projects } = Route.useRouteContext();
  const connections = useSuspenseQuery(connectionsQuery(projects)).data;
  const heading = useRef<HTMLHeadingElement>(null);
  const keepFocus = useKeepFocus(heading);
  const [ending, setEnding] = useState<{ connection: Connection; opener: HTMLElement }>();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["connections"] });
  const end = useMutation({
    mutationFn: ({ project, id }: Connection) => revokeToken(project.id, id),
    onSettled: async (_, error) => {
      await refresh();
      if (error) return;
      setEnding(undefined);
      toast.add({ title: "Connection ended" });
    },
  });
  const workspaceOf = (id: string) => me.workspaces.find((workspace) => workspace.id === id)?.name;
  return (
    <div className="mx-auto max-w-2xl space-y-10" onFocus={keepFocus}>
      <div className="space-y-4">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold outline-none">
          Connections
        </h1>
        <p>
          These programs work in your name. End the ones that you don't know or don't use any more.
        </p>
        {connections.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Nothing is connected</EmptyTitle>
              <EmptyDescription>
                The extension and the command line tool show up here after you connect them.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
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
      {projects.length > 0 && <NewToken onMade={refresh} />}
      <AlertDialog
        open={ending !== undefined}
        onOpenChange={(isOpen) => !isOpen && !end.isPending && setEnding(undefined)}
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
                It stops working at once. You can connect again at any time.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {end.isError && (
              <Alert variant="destructive">
                <AlertTitle>That did not work</AlertTitle>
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
function NewToken({ onMade }: { onMade: () => Promise<void> }) {
  const { me } = Route.useRouteContext();
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [days, setDays] = useState("90");
  const only = me.workspaces.flatMap(({ projects }) => projects);
  const make = useMutation({
    mutationFn: () =>
      createToken(only.length === 1 ? only[0]!.id : projectId, {
        name,
        // The same as the command line tool gets when it signs in.
        scopes: [TokenScope["reports:read"], TokenScope["reports:work"]],
        expires_in_days: Number(days),
      }),
    onSuccess: () => setName(""),
    onSettled: onMade,
  });
  const lines = [
    ["USETARSEE_SERVER", location.origin],
    ["USETARSEE_TOKEN", make.data?.secret],
  ] as const;
  return (
    <section aria-labelledby="new-token" className="space-y-3">
      <h2 id="new-token" className="text-xl font-bold">
        Make a token for CI or a cloud session
      </h2>
      <p>
        On a computer with a browser, run <code>usetarsee sign-in</code> instead.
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
                maxLength={100}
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
                max={365}
                value={days}
                onChange={(event) => setDays(event.target.value)}
                required
                aria-describedby="token-help"
              />
              <FieldDescription id="token-help">
                Whoever has the token can read the reports of this project with their recordings,
                take them and hand over fixes, in your name.
              </FieldDescription>
            </Field>
            {make.isError && (
              <Alert variant="destructive">
                <AlertTitle>That did not work</AlertTitle>
                <AlertDescription>{make.error.message}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={make.isPending} focusableWhenDisabled>
              Make token
            </Button>
          </form>
        </CardContent>
      </Card>
      <div aria-live="polite">
        {make.data && (
          <Alert>
            <AlertTitle>Copy the token now. You can't see it again.</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>Keep both as secrets of your CI or cloud session, never in a file of your code.</p>
              {lines.map(([variable, value]) => (
                <div key={variable} className="space-y-2">
                  <p className="font-mono wrap-anywhere">
                    {variable}={value}
                  </p>
                  <CopyButton text={value ?? ""}>Copy {variable}</CopyButton>
                </div>
              ))}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
}
