import { ApiError } from "@usetarsee/contract/client";
import { Button } from "@usetarsee/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@usetarsee/ui/field";
import { Input } from "@usetarsee/ui/input";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { readAddress } from "../../lib/address.ts";
import {
  askForAccess,
  type Connection,
  connect,
  ConnectProblem,
  disconnect,
  dropAccess,
  onChangeElsewhere,
  readConnection,
} from "../../lib/connection.ts";
import { AllowedSites } from "./allowed-sites.tsx";
import { NextSteps } from "./next-steps.tsx";
import { Shortcuts } from "./shortcuts.tsx";

export function ConnectionPage() {
  const [connection, setConnection] = useState<Connection | null>();
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const read = () =>
      void readConnection()
        .catch(() => undefined)
        .then((saved) => setConnection(saved ?? null));
    read();
    return onChangeElsewhere(() => {
      setNotice("");
      read();
    });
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
      <p className="font-heading flex items-center gap-2 text-lg font-bold">
        <img src="/icon-48.png" alt="" className="size-8" /> usetarsee
      </p>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {connection ? "This browser is connected" : "Connect this browser"}
      </h1>
      <output className="empty:hidden">{notice}</output>
      {connection === null && <ConnectForm onDone={change} />}
      {connection && (
        <>
          <Connected connection={connection} onDone={(text) => change(null, text)} />
          <NextSteps />
          <Shortcuts />
        </>
      )}
      <AllowedSites />
    </main>
  );
}

function ConnectForm({ onDone }: { onDone: (connection: Connection, notice: string) => void }) {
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
      if (!(await askForAccess(read.server))) {
        throw new ConnectProblem("usetarsee needs this permission to reach your server.");
      }
      const { connection, earlierStopped } = await connect(read.server);
      onDone(
        connection,
        earlierStopped
          ? ""
          : "The earlier connection could not be stopped. Remove its token in the web app.",
      );
    } catch (error) {
      const known = error instanceof ConnectProblem || error instanceof ApiError;
      setProblem(known ? error.message : "Something went wrong. Please try again.");
      setBusy(false);
      await dropAccess().catch(() => {});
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
  const [problem, setProblem] = useState("");

  async function leave() {
    if (busy) return;
    setBusy(true);
    try {
      const { stopped } = await disconnect();
      onDone(
        stopped
          ? "This browser is no longer connected."
          : "This browser forgot the connection, but your server could not be reached. Remove the token in the web app too.",
      );
    } catch {
      setProblem(
        "This browser is still connected, because something went wrong. Please try again.",
      );
      setBusy(false);
    }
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
      {problem && <FieldError>{problem}</FieldError>}
    </>
  );
}
