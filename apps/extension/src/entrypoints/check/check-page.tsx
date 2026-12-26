import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@bugmata/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@bugmata/ui/alert";
import { Button, buttonVariants } from "@bugmata/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@bugmata/ui/field";
import { clock } from "@bugmata/ui/moments";
import { NameCheck } from "@bugmata/ui/name-check";
import { captureText, problemText } from "@bugmata/ui/text";
import { Textarea } from "@bugmata/ui/textarea";
import { ApiError } from "@bugmata/contract/client";
import { MAX_NOTE, MAX_TITLE } from "@bugmata/contract/rules";
import { CircleCheck, Pencil } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { readChoices } from "../../capture/choices.ts";
import type { Entry } from "../../capture/messages.ts";
import type { Mark } from "../../capture/picture.ts";
import { Problem, sayProblem } from "../../capture/problem.ts";
import {
  captureOf,
  type Choices,
  send,
  type Sent,
  sentChoices,
  stepOf,
} from "../../capture/send.ts";
import {
  type Draft,
  forget,
  listShots,
  readDraft,
  readVideo,
  saveDraft,
  saveShot,
  type Shot,
} from "../../capture/store.ts";
import { prepareVideo } from "../../capture/video-file.ts";
import { readConnection } from "../../lib/connection.ts";
import { Marks, PictureEditor } from "./picture-editor.tsx";
import { RecordedList } from "./recorded-list.tsx";

const draftId = new URLSearchParams(location.search).get("id") ?? "";

/**
 * Two tabs with one recording would overwrite each other, and one could send what
 * the other just covered. The browser gives this up when the tab closes.
 */
let free: Promise<boolean> | undefined;
const onlyHere = () =>
  (free ??= new Promise<boolean>((resolve) => {
    navigator.locks
      // A page that loads again waits a moment for its former self.
      .request(`check-${draftId}`, { signal: AbortSignal.timeout(1000) }, () => {
        resolve(true);
        return new Promise(() => {});
      })
      .catch(() => resolve(false));
  }));

const PART_ON_SERVER = "Part of it may already be on the server.";
const mayBeOnServer = ({ sent, reported }: Draft) => sent !== undefined || reported === true;

export function CheckPage() {
  const [draft, setDraft] = useState<Draft | null>();
  const [choices, setChoices] = useState<Choices>(new Map());
  const [sent, setSent] = useState<Sent>();
  const [deleted, setDeleted] = useState<{ mayBeOnServer: boolean }>();
  const [twice, setTwice] = useState(false);
  useEffect(() => {
    void onlyHere()
      .then((ours) => (ours ? readDraft(draftId) : Promise.reject(new Error("open twice"))))
      .then(async (saved) => {
        // Without them, QA can still send everything else.
        setChoices(
          saved?.sent
            ? sentChoices(saved)
            : await readChoices(draftId).catch(() => new Map<string, string>()),
        );
        return saved ? prepareVideo(saved) : undefined;
      })
      .then(
        (ready) => setDraft(ready ?? null),
        (error: unknown) => {
          if (error instanceof Error && error.message === "open twice") setTwice(true);
          setDraft(null);
        },
      );
  }, []);

  if (sent) return <Done sent={sent} />;
  if (twice) {
    return (
      <Message title="This recording is open in another tab">
        <p>Go on in that tab, or close it and reload this one.</p>
      </Message>
    );
  }
  if (deleted || draft === null) {
    return (
      <Message title={deleted ? "Recording deleted" : "This recording isn't here anymore"}>
        <p>
          {deleted
            ? `${deleted.mayBeOnServer ? PART_ON_SERVER : "Nothing was sent."} You can close this tab.`
            : "It was submitted or deleted. You can close this tab."}
        </p>
      </Message>
    );
  }
  if (!draft) {
    return (
      <main className="p-6" aria-busy>
        <output>Getting your recording ready…</output>
      </main>
    );
  }
  return <Check first={draft} choices={choices} onSent={setSent} onDeleted={setDeleted} />;
}

function Message({ title, children }: { title: ReactNode; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {title}
      </h1>
      {children}
    </main>
  );
}

const Done = ({ sent }: { sent: Sent }) => (
  <Message title={captureText.submitted}>
    <p className="flex items-start gap-2">
      <CircleCheck aria-hidden className="text-success mt-1 size-4 shrink-0" />
      <span className="wrap-anywhere">
        It's #{sent.number} in {sent.project}, and your team can start on it now.
      </span>
    </p>
    <a className={buttonVariants({ className: "self-start" })} href={sent.url}>
      Open the report
    </a>
  </Message>
);

type Fields = keyof Draft["words"];
const FIELDS: { name: Fields; label: string; most: number }[] = [
  { name: "title", label: captureText.title, most: MAX_TITLE },
  { name: "expected", label: captureText.expected, most: MAX_NOTE },
  { name: "actual", label: captureText.actual, most: MAX_NOTE },
];

const without = (list: string[], key: string) =>
  list.includes(key) ? list.filter((each) => each !== key) : [...list, key];

function Check({
  first,
  choices,
  onSent,
  onDeleted,
}: {
  first: Draft;
  choices: Choices;
  onSent: (sent: Sent) => void;
  onDeleted: (deleted: { mayBeOnServer: boolean }) => void;
}) {
  const [draft, setDraft] = useState(first);
  const [shots, setShots] = useState<Shot[]>([]);
  const [project, setProject] = useState<string | null>();
  const [share, setShare] = useState<number>();
  const [problem, setProblem] = useState<{ title: string; text: string }>();
  const [missing, setMissing] = useState<ReadonlySet<Fields>>(new Set());
  const [waiting, setWaiting] = useState(false);
  const [asking, setAsking] = useState(false);
  const busy = share !== undefined;
  /** The server may have it already, so it must not change anymore. */
  const fixed = draft.sent !== undefined || busy || waiting;

  useEffect(() => {
    void listShots(first.id).then(setShots);
    void readConnection().then((connection) => setProject(connection?.project.name ?? null));
  }, [first.id]);

  // Saved after each change, so that closing the tab loses nothing.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const change = useCallback((edit: (draft: Draft) => Draft) => {
    setDraft((current) => {
      const next = edit(current);
      saving.current = saving.current.then(() => saveDraft(next)).catch(console.error);
      return next;
    });
  }, []);

  async function submit() {
    if (busy) return;
    const empty = new Set(
      FIELDS.map(({ name }) => name).filter((name) => !draft.words[name].trim()),
    );
    setMissing(empty);
    const [toFill] = empty;
    if (toFill) return document.getElementById(toFill)?.focus();
    if (!navigator.onLine) {
      setProblem(problemText.offline);
      return setWaiting(true);
    }
    setWaiting(false);
    setProblem(undefined);
    setShare(0);
    try {
      await saving.current;
      onSent(await send(draft, choices, setShare));
    } catch (error) {
      // First what was saved, because it says whether the server may have a part.
      const saved = await readDraft(draft.id).catch(() => undefined);
      setDraft(saved ?? { ...draft, reported: true });
      setShare(undefined);
      if (error instanceof Problem) {
        return setProblem({ title: problemText.notSent.title, text: error.message });
      }
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        return setProblem({ title: problemText.notSent.title, text: error.message });
      }
      if (!(error instanceof ApiError)) sayProblem(error);
      setProblem(problemText.notSent);
    }
  }

  // Goes out by itself once the connection is back, when QA had already pressed Submit.
  const again = useRef(submit);
  useEffect(() => {
    again.current = submit;
  });
  useEffect(() => {
    if (!waiting) return undefined;
    const go = () => void again.current();
    addEventListener("online", go);
    return () => removeEventListener("online", go);
  }, [waiting]);

  async function removeAll() {
    if (busy) return;
    // Otherwise it could go out while it is being deleted.
    setWaiting(false);
    await saving.current;
    await forget(draft.id, false);
    onDeleted({ mayBeOnServer: mayBeOnServer(draft) });
  }

  return (
    <main className="mx-auto max-w-6xl p-6 lg:p-10">
      <h1 className="text-3xl font-semibold">Check your report</h1>
      <p className="mt-2">
        {captureText.notSentYet} {captureText.check}
      </p>
      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section
          aria-label="Your words"
          className="bg-card border-border rounded-xl border p-5 lg:sticky lg:top-6 lg:order-2"
        >
          <FieldGroup className="gap-5">
            {FIELDS.map(({ name, label, most }) => (
              <Field key={name} data-invalid={missing.has(name) || undefined}>
                <FieldLabel htmlFor={name}>{label}</FieldLabel>
                <Textarea
                  id={name}
                  rows={name === "title" ? 1 : 2}
                  className="min-h-0"
                  maxLength={most}
                  readOnly={fixed}
                  value={draft.words[name]}
                  aria-required
                  aria-invalid={missing.has(name) || undefined}
                  aria-describedby={missing.has(name) ? `${name}-problem` : undefined}
                  onChange={(event) => {
                    const { value } = event.target;
                    change((now) => ({ ...now, words: { ...now.words, [name]: value } }));
                  }}
                />
                {missing.has(name) && (
                  <FieldError id={`${name}-problem`}>{captureText.required}</FieldError>
                )}
              </Field>
            ))}
            {problem && (
              <Alert variant="destructive">
                <AlertTitle>{problem.title}</AlertTitle>
                <AlertDescription>{problem.text}</AlertDescription>
              </Alert>
            )}
            {waiting && !busy && (
              // Otherwise the report could go out while QA still covers something.
              <Button
                variant="outline"
                onClick={() => {
                  setWaiting(false);
                  setProblem(undefined);
                }}
              >
                Change it before it goes out
              </Button>
            )}
            {project === null && (
              <p className="text-sm">
                This browser is not connected.{" "}
                <button
                  type="button"
                  className="text-link underline"
                  onClick={() => void browser.runtime.openOptionsPage()}
                >
                  Connect it
                </button>{" "}
                before you submit.
              </p>
            )}
            {draft.sent && !busy && (
              <p className="text-sm">
                Part of this report may have arrived already, so you can't change it here anymore.
              </p>
            )}
            <div className="space-y-2">
              <Button className="w-full" onClick={submit} aria-disabled={busy}>
                {busy ? "Sending…" : captureText.submit}
              </Button>
              {busy && (
                <progress
                  className="accent-foreground w-full"
                  aria-label="Sent so far"
                  value={share}
                  max={1}
                />
              )}
              {project && (
                <p className="text-muted-foreground text-sm wrap-anywhere">Goes to {project}.</p>
              )}
            </div>
            <Button variant="outline" onClick={() => setAsking(true)} aria-disabled={busy}>
              Delete this recording
            </Button>
          </FieldGroup>
        </section>
        {/* `inert` also stops the keyboard, so nothing here can change while it is sent. */}
        <div className="space-y-10 lg:order-1 inert:opacity-60" inert={fixed}>
          <Evidence
            draft={draft}
            choices={choices}
            shots={shots}
            setShots={setShots}
            change={change}
          />
        </div>
      </div>
      <AlertDialog open={asking && !busy} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this recording?</AlertDialogTitle>
            <AlertDialogDescription>
              {mayBeOnServer(draft)
                ? `It will be deleted on this device. ${PART_ON_SERVER}`
                : "Nothing was sent yet, so it'll be gone for good."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={removeAll}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function Section({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{title}</h2>
        {help && <p className="text-muted-foreground text-sm">{help}</p>}
      </div>
      {children}
    </section>
  );
}

type Change = (edit: (draft: Draft) => Draft) => void;

function Evidence({
  draft,
  choices,
  shots,
  setShots,
  change,
}: {
  draft: Draft;
  choices: Choices;
  shots: Shot[];
  setShots: (shots: Shot[]) => void;
  change: Change;
}) {
  const { entries, out } = draft;
  const outEntries = useMemo(() => new Set(out.entries), [out.entries]);
  const hiddenNames = useMemo(() => new Set(draft.hiddenNames), [draft.hiddenNames]);
  const revealed = useMemo(
    () => new Map([...choices].filter(([key]) => draft.revealed.includes(key))),
    [choices, draft.revealed],
  );
  const toggleEntry = useCallback(
    (key: string) =>
      change((now) => ({ ...now, out: { ...now.out, entries: without(now.out.entries, key) } })),
    [change],
  );
  const steps = useMemo(
    () =>
      (entries ?? []).filter(
        (entry): entry is Extract<Entry, { kind: "step" }> =>
          entry.kind === "step" && !outEntries.has(entry.key),
      ),
    [entries, outEntries],
  );
  const optionsAt = new Map(
    steps.flatMap(({ key }, at) => (choices.has(key) ? [[at, revealed.has(key)] as const] : [])),
  );
  const hiddenAt = new Set(steps.flatMap(({ key }, at) => (hiddenNames.has(key) ? [at] : [])));

  return (
    <>
      {(shots.length > 0 || !draft.video) && (
        <Section title={shots.length === 1 ? "Screenshot" : "Screenshots"}>
          {shots.length === 0 && (
            <p className="text-sm">
              No screenshot here. Another tab was in front when you stopped.
            </p>
          )}
          <Pictures draft={draft} shots={shots} setShots={setShots} change={change} />
        </Section>
      )}
      {draft.video && <VideoPart draft={draft} video={draft.video} change={change} />}
      {(optionsAt.size > 0 || steps.some(({ data }) => data.name)) && (
        <Section title={captureText.names} help={captureText.namesHelp}>
          <NameCheck
            className="max-h-96 overflow-y-auto"
            steps={steps.map(({ key, data }) => stepOf(data, false, revealed.get(key)))}
            hidden={hiddenAt}
            options={optionsAt}
            onReveal={(at) =>
              change((now) => ({ ...now, revealed: without(now.revealed, steps[at]!.key) }))
            }
            onToggle={(at) =>
              change((now) => ({
                ...now,
                hiddenNames: without(now.hiddenNames, steps[at]!.key),
              }))
            }
          />
        </Section>
      )}
      {entries && (
        <Section
          title="Everything we recorded"
          help="Remove anything your team doesn't need to see. The report says how many things you removed, but not what they were."
        >
          <RecordedList
            entries={entries}
            out={outEntries}
            hiddenNames={hiddenNames}
            revealed={revealed}
            onToggle={toggleEntry}
          />
        </Section>
      )}
      <About
        draft={draft}
        choices={choices}
        hasShots={shots.some(({ key }) => !out.shots.includes(key))}
        change={change}
      />
    </>
  );
}

/** One address for each file, for as long as this page is open. */
const addresses = new WeakMap<Blob, string>();
function addressOf(file: Blob): string {
  const address = addresses.get(file) ?? URL.createObjectURL(file);
  addresses.set(file, address);
  return address;
}

function Pictures({
  draft,
  shots,
  setShots,
  change,
}: {
  draft: Draft;
  shots: Shot[];
  setShots: (shots: Shot[]) => void;
  change: Change;
}) {
  async function save(shot: Shot, marks: Mark[]) {
    const next = { ...shot, marks };
    await saveShot(next);
    setShots(shots.map((each) => (each.key === shot.key ? next : each)));
  }
  return (
    <ul className="grid gap-5 not-only:grid-cols-1 sm:has-[>:nth-child(2)]:grid-cols-2">
      {shots.map((shot, at) => (
        <Picture
          key={shot.key}
          shot={shot}
          label={`Screenshot ${at + 1} at ${clock(shot.taken_ms)}`}
          isOut={draft.out.shots.includes(shot.key)}
          onSave={(marks) => save(shot, marks)}
          onToggle={() =>
            change((now) => ({
              ...now,
              out: { ...now.out, shots: without(now.out.shots, shot.key) },
            }))
          }
        />
      ))}
    </ul>
  );
}

function Picture({
  shot,
  label,
  isOut,
  onSave,
  onToggle,
}: {
  shot: Shot;
  label: string;
  isOut: boolean;
  onSave: (marks: Mark[]) => Promise<void>;
  onToggle: () => void;
}) {
  const url = addressOf(shot.blob);
  const [editing, setEditing] = useState(false);
  return (
    <li className="space-y-2">
      {isOut ? (
        <p className="border-border text-muted-foreground flex min-h-24 items-center justify-center rounded-lg border text-sm">
          Removed
        </p>
      ) : (
        <svg
          role="img"
          aria-label={label}
          viewBox={`0 0 ${shot.width} ${shot.height}`}
          className="border-border w-full rounded-lg border"
        >
          <image href={url} width={shot.width} height={shot.height} />
          <Marks marks={shot.marks} width={shot.width} />
        </svg>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-auto font-mono">{clock(shot.taken_ms)}</span>
        {!isOut && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Draw or cover<span className="sr-only"> on {label}</span>
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={onToggle}>
          {isOut ? "Undo" : "Remove"}
          <span className="sr-only"> {label}</span>
        </Button>
      </div>
      {editing && (
        <PictureEditor
          shot={shot}
          url={url}
          onCancel={() => setEditing(false)}
          onDone={(marks) => void onSave(marks).then(() => setEditing(false))}
        />
      )}
    </li>
  );
}

function VideoPart({
  draft,
  video,
  change,
}: {
  draft: Draft;
  video: NonNullable<Draft["video"]>;
  change: Change;
}) {
  const [file, setFile] = useState<Blob>();
  useEffect(() => void readVideo(draft.id).then(setFile), [draft.id]);
  const { out } = draft;
  const hasSound = video.microphone || video.page_sound;
  const toggle = (part: "video" | "sound") =>
    change((now) => ({ ...now, out: { ...now.out, [part]: !now.out[part] } }));
  return (
    <Section
      title="Video"
      help="Watch it before you submit. We don't hide anything in a video, so it shows whatever was on the screen."
    >
      {video.surface === "screen" && !out.video && (
        <Alert>
          <AlertTitle>This looks like your whole screen</AlertTitle>
          <AlertDescription>
            It can show your other apps and messages. If you're not sure, remove the video.
          </AlertDescription>
        </Alert>
      )}
      {out.video ? (
        <p className="border-border text-muted-foreground flex min-h-24 items-center justify-center rounded-lg border text-sm">
          Removed
        </p>
      ) : (
        // It has no spoken text that we could offer as captions.
        // oxlint-disable-next-line jsx-a11y/media-has-caption
        <video
          controls
          src={file && addressOf(file)}
          muted={out.sound}
          aria-label="Your video"
          className="border-border w-full rounded-lg border bg-black"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => toggle("video")}>
          {out.video ? "Undo removing the video" : "Remove the video"}
        </Button>
        {hasSound && !out.video && (
          <Button size="sm" variant="outline" onClick={() => toggle("sound")}>
            {out.sound ? "Put the sound back" : "Remove only the sound"}
          </Button>
        )}
      </div>
    </Section>
  );
}

const MISSING_TEXT: Partial<Record<string, string>> = {
  frames: "Parts of the page that come from other sites",
  steps: "Steps",
  network: "Requests",
  logs: "Console messages",
  screenshot: "Screenshot",
  video: "Video",
  older_entries: "The beginning, because the recording was very long",
};

function About({
  draft,
  choices,
  hasShots,
  change,
}: {
  draft: Draft;
  choices: Choices;
  hasShots: boolean;
  change: Change;
}) {
  const capture = useMemo(() => {
    const shot = { kind: "screenshot", media_type: "image/png", bytes: 1, taken_ms: 0 } as const;
    return captureOf(draft, hasShots ? [shot] : [], choices);
  }, [draft, choices, hasShots]);
  const { page, environment, redactions } = capture;
  const title = draft.capture.page.title;
  const missing = capture.not_captured.flatMap((what) => MISSING_TEXT[what] ?? []);
  const hidden =
    redactions.headers + redactions.inputs + redactions.urls + redactions.secrets_in_text;
  const rows: [string, ReactNode][] = [
    ["Address", page.url],
    ...(title
      ? [
          [
            "Page title",
            <span key="title" className="flex items-center gap-3">
              <span className="min-w-0 flex-1">{draft.titleHidden ? "Hidden" : title}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => change((now) => ({ ...now, titleHidden: !now.titleHidden }))}
              >
                {draft.titleHidden ? "Undo" : "Hide"}
                <span className="sr-only"> the page title</span>
              </Button>
            </span>,
          ] as [string, ReactNode],
        ]
      : []),
    ["Browser", [environment.browser, environment.os].filter(Boolean).join(" on ")],
    ["Page size", `${environment.viewport.join(" × ")} at ${environment.device_pixel_ratio}×`],
    ["Time zone", environment.timezone],
    ["Language", environment.language],
    [
      "Hidden for you",
      hidden
        ? `${hidden} ${hidden === 1 ? "value" : "values"}, such as typed text, parts of addresses and tokens`
        : "Nothing had to be hidden",
    ],
    ...(missing.length ? [["Not in this report", missing.join(", ")] as [string, ReactNode]] : []),
    ...(page.missing_frames?.length
      ? [["Other sites", page.missing_frames.join(", ")] as [string, ReactNode]]
      : []),
  ];
  return (
    <Section title="Also in the report">
      <dl className="border-border rounded-lg border text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="border-border grid gap-x-4 px-3 py-2 not-first:border-t sm:grid-cols-[10rem_1fr] sm:items-center"
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
