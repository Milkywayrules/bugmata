import { SIGN_IN_CODE_MINUTES } from "@bugmata/contract/rules";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Button } from "@bugmata/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@bugmata/ui/field";
import { Input } from "@bugmata/ui/input";
import { type FormEvent, useState } from "react";
import { sendCode, signIn } from "../lib/auth.ts";
import { meQuery } from "../lib/queries.ts";
import { useAction } from "../lib/action.ts";

/** Only a path on this site, so that a link cannot send people somewhere else. */
function safePath(next: unknown): string | undefined {
  if (typeof next !== "string") return undefined;
  const url = URL.parse(next, location.origin);
  if (url?.origin !== location.origin || url.pathname.startsWith("//")) return undefined;
  return url.pathname + url.search + url.hash;
}

export const Route = createFileRoute("/sign-in")({
  // Always name `next`: the router keeps the raw value of a field that is left out.
  validateSearch: (search): { next?: string } => ({ next: safePath(search["next"]) }),
  beforeLoad: async ({ context, search }) => {
    if (await context.queryClient.fetchQuery(meQuery)) {
      throw redirect({ href: search.next ?? "/" });
    }
  },
  head: () => ({ meta: [{ title: "Sign in · bugmata" }] }),
  component: SignIn,
});

function SignIn() {
  const router = useRouter();
  const { next } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const send = useAction({ mutationFn: () => sendCode(email) });
  const enter = useAction({
    mutationFn: () => signIn(email, code),
    onSuccess: () => router.navigate({ href: next ?? "/", replace: true }),
  });
  // After a failed request, a code that came before still works.
  const [hasCode, setHasCode] = useState(false);
  const asksCode = send.isSuccess || hasCode;
  const step = asksCode ? enter : send;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!step.isPending) step.mutate();
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 p-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Sign in to bugmata</h1>
        <p className="text-muted-foreground">
          {send.isSuccess
            ? `We sent a code to ${email}. It works for ${SIGN_IN_CODE_MINUTES} minutes.`
            : hasCode
              ? `Enter the newest code we sent to ${email}.`
              : "We'll email you a code. New here? This also creates your account."}
        </p>
      </header>
      <form onSubmit={submit}>
        <FieldGroup>
          {asksCode ? (
            <Field data-invalid={enter.isError || undefined}>
              <FieldLabel htmlFor="code">Code</FieldLabel>
              <Input
                key="code"
                id="code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                required
                // The person just asked for this field.
                // oxlint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                aria-invalid={enter.isError || undefined}
                aria-describedby="code-help"
              />
              <FieldDescription id="code-help">The six digits from the email.</FieldDescription>
              {enter.isError && <FieldError>{enter.error.message}</FieldError>}
            </Field>
          ) : (
            <Field data-invalid={send.isError || undefined}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                key="email"
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value.trim())}
                autoComplete="email"
                required
                aria-invalid={send.isError || undefined}
              />
              {send.isError && <FieldError>{send.error.message}</FieldError>}
            </Field>
          )}
          <Button type="submit" aria-disabled={step.isPending || undefined}>
            {asksCode ? "Sign in" : "Send me a code"}
          </Button>
          {send.isError && !hasCode && (
            <Button variant="ghost" onClick={() => setHasCode(true)}>
              I already have a code
            </Button>
          )}
          {asksCode && (
            <Button
              variant="ghost"
              // The code that is on its way can still sign this person in.
              disabled={enter.isPending}
              focusableWhenDisabled
              onClick={() => {
                send.reset();
                enter.reset();
                setCode("");
                setHasCode(false);
              }}
            >
              Use another email or ask for a new code
            </Button>
          )}
        </FieldGroup>
      </form>
    </main>
  );
}
