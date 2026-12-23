import { ApiError } from "@usetarsee/contract/client";
import { Button } from "@usetarsee/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { readAddress } from "../../lib/address.ts";
import {
  type Connection,
  connect,
  ConnectProblem,
  disconnect,
  readConnection,
} from "../../lib/connection.ts";

export function ConnectionPage() {
  const [connection, setConnection] = useState<Connection | null>();
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    void readConnection().then((saved) => setConnection(saved ?? null));
  }, []);

  /** The button that had the focus is gone after this, so the heading takes it. */
  function change(next: Connection | null, text: string) {
    setConnection(next);
    setNotice(text);
    heading.current?.focus();
  }

  return (
    <main
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6"
      aria-busy={connection === undefined}
    >
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {connection ? "This browser is connected" : "Connect this browser"}
      </h1>
      <output className="empty:hidden">{notice}</output>
      {connection === null && (
        <ConnectForm onDone={(next) => change(next, "You can close this tab.")} />
      )}
      {connection && <Connected connection={connection} onDone={(text) => change(null, text)} />}
    </main>
  );
}

function ConnectForm({ onDone }: { onDone: (connection: Connection) => void }) {
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const read = readAddress(address);
    if ("problem" in read) return setProblem(read.problem);
    setProblem("");
    setBusy(true);
    try {
      // The browser only asks right after a click, so nothing may wait before this.
      const { protocol, hostname, host } = new URL(read.server);
      const allowed = await browser.permissions.request({
        origins: [`${protocol}//${hostname}/*`],
      });
      if (!allowed) throw new ConnectProblem(`usetarsee may not reach ${host} without this.`);
      onDone(await connect(read.server));
    } catch (error) {
      const known = error instanceof ConnectProblem || error instanceof ApiError;
      setProblem(known ? error.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <FieldGroup>
        <Field data-invalid={problem ? true : undefined}>
          <FieldLabel htmlFor="server">Address of your usetarsee</FieldLabel>
          <Input
            id="server"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "server-problem server-help" : "server-help"}
          />
          <FieldDescription id="server-help">
            The address where you read reports. You sign in there and choose a project.
          </FieldDescription>
          {problem && <FieldError id="server-problem">{problem}</FieldError>}
        </Field>
        <Button type="submit" aria-disabled={busy}>
          {busy ? "Waiting for you to sign in…" : "Connect"}
        </Button>
      </FieldGroup>
    </form>
  );
}

function Connected({
  connection,
  onDone,
}: {
  connection: Connection;
  onDone: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function leave() {
    if (busy) return;
    setBusy(true);
    const { stopped } = await disconnect(connection);
    onDone(
      stopped
        ? "This browser is no longer connected."
        : "This browser forgot the connection, but your server could not be reached. Remove the token in the web app too.",
    );
  }

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted-foreground">Project</dt>
        <dd className="break-words">{connection.project.name}</dd>
        <dt className="text-muted-foreground">Server</dt>
        <dd className="break-all">{new URL(connection.server).host}</dd>
        <dt className="text-muted-foreground">Until</dt>
        <dd>
          {new Date(connection.expires_at).toLocaleDateString(undefined, { dateStyle: "long" })}
        </dd>
      </dl>
      <Button variant="outline" onClick={leave} aria-disabled={busy}>
        Disconnect
      </Button>
    </>
  );
}
