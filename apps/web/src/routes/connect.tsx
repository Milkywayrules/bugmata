import { connectionAnswerSchema } from "@usetarsee/contract";
import { answerConnection } from "@usetarsee/contract/client";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent } from "@usetarsee/ui/card";
import { Field, FieldLabel } from "@usetarsee/ui/field";
import { NativeSelect, NativeSelectOption } from "@usetarsee/ui/native-select";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { signOut } from "../lib/auth.ts";
import { meQuery } from "../lib/queries.ts";

const PROGRAMS = {
  extension: {
    title: "Connect your browser?",
    may: "The usetarsee extension will send bug reports to this project. It can't read them.",
    warning: "If a page with an error opens next, never send anyone its address.",
  },
  cli: {
    title: "Connect the command line tool?",
    may: "It will read the reports of this project with their recordings and screenshots, take them and hand over fixes. AI coding tools can use it too.",
    warning: "Never send anyone the address of the page that opens next. It would let them in.",
  },
};

const NAMES = [
  "client",
  "redirect_uri",
  "state",
  "code_challenge",
  "name",
] as const satisfies readonly string[];
type Asked = Partial<Record<(typeof NAMES)[number], string>>;

/**
 * Where the extension and the CLI ask to be let in. The steps are in the README of
 * packages/contract. Everything in the address was written by the program that asks,
 * and nothing is sent before a person presses a button.
 */
export const Route = createFileRoute("/connect")({
  validateSearch: (search: Record<string, unknown>): Asked =>
    // The router reads a value such as 123 as a number.
    Object.fromEntries(
      NAMES.map((name) => [name, search[name] === undefined ? undefined : String(search[name])]),
    ),
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.fetchQuery(meQuery);
    if (!me) throw redirect({ to: "/sign-in", search: { next: location.href } });
    return { me };
  },
  head: () => ({ meta: [{ title: "Connect · usetarsee" }] }),
  component: Connect,
});

function Connect() {
  const asked = Route.useSearch();
  const { me } = Route.useRouteContext();
  const router = useRouter();
  const id = useId();
  const picker = useRef<HTMLSelectElement>(null);
  const projects = me.workspaces.flatMap((workspace) =>
    workspace.projects.map((project) => ({ ...project, workspace: workspace.name })),
  );
  const [projectId, setProjectId] = useState(
    // Whoever invited this person may have an older workspace, so the first one is no good guess.
    me.workspaces.length > 1 && projects.length > 1 ? "" : (projects[0]?.id ?? ""),
  );
  const answer = useMutation({
    mutationFn: async (choice: "allow" | "deny") => {
      const parsed = connectionAnswerSchema.parse({
        ...asked,
        answer: choice,
        ...(choice === "allow" && { project_id: projectId }),
      });
      const { redirect_to } = await answerConnection(parsed);
      // The server made this address and knows the program behind it, so it stays as it is.
      location.assign(redirect_to);
    },
  });
  const leave = useMutation({
    mutationFn: signOut,
    onSuccess: () => router.navigate({ to: "/sign-in", search: { next: location.href } }),
  });

  const whole = connectionAnswerSchema.safeParse({
    ...asked,
    answer: "allow",
    project_id: "any",
  });
  if (!whole.success || whole.data.answer !== "allow") {
    return (
      <Page title="This link is not complete">
        <p>Go back to the extension or the command line tool, and start again from there.</p>
      </Page>
    );
  }
  if (answer.isSuccess) {
    return (
      <Page key="done" title={answer.variables === "allow" ? "Connected" : "Nothing was connected"}>
        <p>You can close this window.</p>
      </Page>
    );
  }
  const program = PROGRAMS[whole.data.client];
  const [only] = projects;
  return (
    <Page key="ask" title={program.title}>
      {only ? (
        <>
          <Card>
            <CardContent className="space-y-4">
              {projects.length === 1 ? (
                <p className="wrap-anywhere">
                  Project: <strong>{only.name}</strong> in <bdi>{only.workspace}</bdi>
                </p>
              ) : (
                <Field>
                  <FieldLabel htmlFor={id}>Project</FieldLabel>
                  <NativeSelect
                    ref={picker}
                    required
                    id={id}
                    className="w-full"
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                  >
                    {!projectId && (
                      <NativeSelectOption value="">Choose a project</NativeSelectOption>
                    )}
                    {projects.map((project) => (
                      <NativeSelectOption key={project.id} value={project.id}>
                        {me.workspaces.length > 1
                          ? `${project.name} (${project.workspace})`
                          : project.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
              )}
              <p>{program.may} It can never confirm a fix. Only a person can do that here.</p>
              <p>The connection ends after 90 days.</p>
              {/* The program wrote the name, so it must not look like words of ours. */}
              <dl className="border-t pt-4">
                <dt className="text-muted-foreground text-sm">
                  The program chose this name. We can't check it.
                </dt>
                <dd className="font-mono text-sm wrap-anywhere">
                  <bdi>{whole.data.name}</bdi>
                </dd>
              </dl>
            </CardContent>
          </Card>
          <p>
            <strong>Did you just start this yourself?</strong> If not, press “Don't allow”.
          </p>
          <p>{program.warning}</p>
        </>
      ) : (
        <p>You are not in any project yet. Ask someone in your team to invite you.</p>
      )}
      {answer.isError && (
        <Alert variant="destructive">
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{answer.error.message}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {only && (
          <Button
            size="lg"
            disabled={answer.isPending}
            focusableWhenDisabled
            onClick={() => {
              if (picker.current?.reportValidity() ?? true) answer.mutate("allow");
            }}
          >
            Allow
          </Button>
        )}
        <Button
          size="lg"
          variant="outline"
          disabled={answer.isPending}
          focusableWhenDisabled
          onClick={() => answer.mutate("deny")}
        >
          Don't allow
        </Button>
      </div>
      <footer className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-sm">
        <span className="wrap-anywhere">Signed in as {me.person.email}</span>
        <Button
          variant="link"
          className="px-0"
          size="sm"
          disabled={leave.isPending}
          focusableWhenDisabled
          onClick={() => leave.mutate()}
        >
          Use another account
        </Button>
        {leave.isError && <span role="alert">{leave.error.message}</span>}
      </footer>
    </Page>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Not on "Allow", so that a stray Enter lets nothing in.
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <p className="font-heading text-lg font-semibold">usetarsee</p>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {title}
      </h1>
      {children}
    </main>
  );
}
