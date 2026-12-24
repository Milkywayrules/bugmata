import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Field, FieldLabel } from "@usetarsee/ui/field";
import { clock } from "@usetarsee/ui/moments";
import { Switch } from "@usetarsee/ui/switch";
import { captureText } from "@usetarsee/ui/text";
import { Camera, Circle, Pause, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { type Browser, browser } from "wxt/browser";
import type { Answer, Intent, LiveState } from "../../capture/messages.ts";
import { allowedSites, askForSite, siteName, siteOf } from "../../capture/sites.ts";
import { type Draft, listDrafts } from "../../capture/store.ts";
import { ask, useElapsed, useLive } from "../../lib/ask.ts";
import { type Connection, onChangeElsewhere, readConnection } from "../../lib/connection.ts";

/** Opens in a tab. A popup closes as soon as the browser asks for a permission. */
async function openConnectPage(): Promise<void> {
  await browser.runtime.openOptionsPage();
  window.close();
}

export function Popup() {
  const [connection, setConnection] = useState<Connection | null>();
  const [tab, setTab] = useState<Browser.tabs.Tab>();
  const [live, setLive] = useLive();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const read = () =>
      void readConnection()
        .catch(() => undefined)
        .then((saved) => setConnection(saved ?? null));
    read();
    void browser.tabs.query({ active: true, currentWindow: true }).then(([found]) => setTab(found));
    void listDrafts().then(setDrafts);
    return onChangeElsewhere(read);
  }, []);

  /** Closes the popup when another page takes over, and shows what went wrong otherwise. */
  function show(answer: Answer, close = false) {
    if (answer.problem) return setProblem(answer.problem);
    setProblem("");
    setLive(answer.live);
    if (close) window.close();
  }

  const loading = connection === undefined || live === undefined;
  return (
    <main className="w-80 space-y-4 p-5" aria-busy={loading}>
      <h1 className="text-xl font-semibold">{live ? "Recording" : "usetarsee"}</h1>
      {!loading && live && <Running live={live} tab={tab} show={show} />}
      {!loading && !live && !connection && (
        <>
          <p>Connect this browser to your project first.</p>
          <Button className="w-full" onClick={openConnectPage}>
            Connect
          </Button>
        </>
      )}
      {!loading && !live && connection && <Ready connection={connection} tab={tab} show={show} />}
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      )}
      {!loading && !live && drafts.length > 0 && <Drafts drafts={drafts} />}
    </main>
  );
}

type Show = (answer: Answer, close?: boolean) => void;

/**
 * Tells the background what should follow, then lets the browser ask. In Firefox
 * the popup closes with that question, and the background goes on without it.
 */
async function askThenDo(intent: Intent): Promise<Answer> {
  void ask({ type: "intend", intent });
  const granted = await askForSite(intent.site).catch(() => false);
  const answer = await ask({ type: "allowed", granted });
  if (granted || answer.problem) return answer;
  const site = siteName(intent.site);
  return { ...answer, problem: `Without your permission for ${site}, nothing is recorded there.` };
}

function Ready({
  connection,
  tab,
  show,
}: {
  connection: Connection;
  tab: Browser.tabs.Tab | undefined;
  show: Show;
}) {
  const [video, setVideo] = useState(false);
  const [allowed, setAllowed] = useState(true);
  const [busy, setBusy] = useState(false);
  const site = siteOf(tab?.url);
  useEffect(() => {
    void allowedSites().then((sites) => setAllowed(site === undefined || sites.includes(site)));
  }, [site]);

  function record() {
    if (busy || !site || !tab?.id) return;
    setBusy(true);
    void askThenDo({ what: video ? "video" : "record", tabId: tab.id, site }).then((answer) => {
      setBusy(false);
      show(answer, true);
    });
  }
  async function screenshot() {
    if (busy || !tab?.id) return;
    setBusy(true);
    const answer = await ask({ type: "screenshot", tabId: tab.id });
    setBusy(false);
    show(answer, true);
  }

  return (
    <>
      <p className="text-muted-foreground text-sm">
        Reports go to{" "}
        <strong className="text-foreground break-words">{connection.project.name}</strong>
      </p>
      {tab && !site && (
        <p className="text-sm">
          This page can't be recorded. Open the page with the bug, then come back here.
        </p>
      )}
      <Field orientation="horizontal">
        <FieldLabel htmlFor="video">{captureText.video}</FieldLabel>
        <Switch id="video" checked={video} onCheckedChange={setVideo} />
      </Field>
      <div className="space-y-2">
        <Button className="w-full" onClick={record} aria-disabled={busy || !site}>
          <Circle aria-hidden className="fill-current" /> {captureText.record}
        </Button>
        {site && !allowed && (
          <p className="text-muted-foreground text-sm">
            Your browser asks first if usetarsee may read{" "}
            <span className="break-all">{siteName(site)}</span>.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Button variant="outline" className="w-full" onClick={screenshot} aria-disabled={busy}>
          <Camera aria-hidden /> {captureText.screenshot}
        </Button>
        <p className="text-muted-foreground text-sm">{captureText.screenshotHelp}</p>
      </div>
      <Button variant="link" className="h-auto p-0" onClick={openConnectPage}>
        Settings
      </Button>
    </>
  );
}

function Running({
  live,
  tab,
  show,
}: {
  live: LiveState;
  tab: Browser.tabs.Tab | undefined;
  show: Show;
}) {
  const elapsed = useElapsed(live.startedAt);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const here = tab?.id === live.tabId;
  const site = siteOf(tab?.url);

  async function run(work: Promise<Answer>, close = false) {
    if (busy) return;
    setBusy(true);
    const answer = await work;
    setBusy(false);
    show(answer, close);
  }

  return (
    <>
      <p className="flex items-center gap-2">
        {live.paused ? (
          <Pause aria-hidden className="size-4" />
        ) : (
          <Circle aria-hidden className="size-3 fill-current" />
        )}
        <span>
          {live.paused ? "Paused" : live.video ? "Recording with video" : "Recording"}{" "}
          <span role="timer" className="font-mono">
            {clock(elapsed)}
          </span>
        </span>
      </p>
      {live.paused && (
        <Alert>
          <AlertTitle>This tab is on another site</AlertTitle>
          <AlertDescription>
            <p>Nothing is recorded here until you allow it.</p>
            {here && site && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void run(askThenDo({ what: "go_on", tabId: live.tabId, site }))}
              >
                Allow {siteName(site)}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <Button
        className="w-full"
        onClick={() => void run(ask({ type: "stop" }), true)}
        aria-disabled={busy}
      >
        <Square aria-hidden className="fill-current" /> Stop and check
      </Button>
      <div className="space-y-2">
        <Button
          variant="outline"
          className="w-full"
          aria-disabled={busy || live.paused || !here}
          onClick={() => {
            if (!live.paused && here) void run(ask({ type: "screenshot", tabId: live.tabId }));
          }}
        >
          <Camera aria-hidden /> Take a screenshot
        </Button>
        <p className="text-muted-foreground text-sm" aria-live="polite">
          {here
            ? `${live.screenshots} taken. One more is added when you stop.`
            : "You are recording another tab. Go there for a screenshot."}
        </p>
      </div>
      <Button
        variant="link"
        className="h-auto p-0"
        onClick={() => {
          if (!sure) return setSure(true);
          void run(ask({ type: "discard" }), true);
        }}
      >
        {sure ? "Press again to delete this recording" : "Delete this recording"}
      </Button>
    </>
  );
}

function Drafts({ drafts }: { drafts: Draft[] }) {
  return (
    <section className="border-border space-y-2 border-t pt-4" aria-labelledby="drafts">
      <h2 id="drafts" className="text-sm font-bold">
        Not submitted yet
      </h2>
      <ul className="max-h-40 space-y-1 overflow-y-auto">
        {drafts.map((draft) => (
          <li key={draft.id}>
            <a
              className="text-link block truncate text-sm underline"
              href={browser.runtime.getURL(`/check.html?id=${draft.id}`)}
              target="_blank"
              rel="noreferrer"
            >
              {draft.words.title || draft.capture.page.title || "Without a title"}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
