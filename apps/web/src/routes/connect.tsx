import { connectionAnswerSchema } from "@usetarsee/contract";
import { answerConnection, ApiError } from "@usetarsee/contract/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Card, CardContent } from "@usetarsee/ui/card";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ProjectPicker, stillChosen } from "../components/project-picker.tsx";
import { signOut } from "../lib/auth.ts";
import { useKeepFocus } from "../lib/keep-focus.ts";
import { meQuery } from "../lib/queries.ts";
import { useAction } from "../lib/action.ts";

const PROGRAMS = {
  extension: {
    title: "Connect your browser?",
    may: "The usetarsee extension will send bug reports to this project. It can't read them. It also sees your name and email address.",
    warning: "If a page with an error opens next, never send anyone its address.",
  },
  cli: {
    title: "Connect the command line tool?",
    may: "It will read the reports of this project with their recordings and screenshots, take them, assign them and hand over fixes. It also sees your name and email address. AI coding tools can use it too.",
    warning: "Never send anyone the address of the page that opens next. It would let them in.",
  },
};

const ON_THIS_COMPUTER = /^http:\/\/(127\.0\.0\.1|\[::1\]):\d+\/callback$/;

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
  const { me: before } = Route.useRouteContext();
  // After a while, coming back to this tab asks again. The person may have lost a project,
  // or their session, or somebody else may have signed in.
  const now = useQuery(meQuery).data;
  const me = now ?? before;
  const [hasLeft, setHasLeft] = useState(false);
  const changed = !hasLeft && now !== undefined && now?.person.id !== before.person.id;
  useEffect(() => {
    if (changed) location.reload();
  }, [changed]);
  const client = useQueryClient();
  const router = useRouter();
  const picker = useRef<HTMLSelectElement>(null);
  const projects = me.workspaces.flatMap((workspace) => workspace.projects);
  const [picked, setProjectId] = useState(
    // Whoever invited this person may have an older workspace, so the first one is no good guess.
    me.workspaces.length > 1 && projects.length > 1 ? "" : (projects[0]?.id ?? ""),
  );
  const projectId = stillChosen(projects, picked);
  const answer = useAction({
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
    // Does not wait, so that the person hears about the refusal at once.
    onError: () => void client.invalidateQueries({ queryKey: meQuery.queryKey }),
  });
  const leave = useAction({
    mutationFn: signOut,
    onSuccess: () => {
      setHasLeft(true);
      return router.navigate({ to: "/sign-in", search: { next: location.href } });
    },
  });

  // Nobody may answer here until the page has loaded for whoever is there now.
  if (changed) {
    return (
      <Page key="changed" title="One moment…">
        <p>This page loads again, because you are not signed in as before.</p>
      </Page>
    );
  }
  if (hasLeft || leave.isPending) {
    return (
      <Page key="left" title={hasLeft ? "You are signed out" : "Signing out…"}>
        {hasLeft && <p>The page to sign in opens next.</p>}
      </Page>
    );
  }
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
  // The server has the last word, also about extensions. This only spares people a try.
  const isUnknown =
    (whole.data.client === "cli" && !ON_THIS_COMPUTER.test(whole.data.redirect_uri)) ||
    (answer.error instanceof ApiError &&
      answer.error.fields.some(({ path }) => path === "redirect_uri"));
  if (isUnknown) {
    return (
      <Page key="unknown" title="We don't know this program">
        <p>
          Nothing was connected. Start again from the extension or the command line tool. If you see
          this again, the program is not ours, or this server is not set up for it.
        </p>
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
              <ProjectPicker
                ref={picker}
                workspaces={me.workspaces}
                value={projectId}
                onChange={setProjectId}
              />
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
          disabled={leave.isPending || answer.isPending}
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
  const keepFocus = useKeepFocus(heading);
  return (
    <main>
      <div
        onFocus={keepFocus}
        className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6"
      >
        <p className="font-heading text-lg font-semibold">usetarsee</p>
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
          {title}
        </h1>
        {children}
      </div>
    </main>
  );
}
