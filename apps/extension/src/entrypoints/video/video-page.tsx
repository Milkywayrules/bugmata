import { Alert, AlertDescription, AlertTitle } from "@usetarsee/ui/alert";
import { Button } from "@usetarsee/ui/button";
import { Field, FieldLabel } from "@usetarsee/ui/field";
import { clock } from "@usetarsee/ui/moments";
import { Switch } from "@usetarsee/ui/switch";
import { captureText } from "@usetarsee/ui/text";
import { AppWindow, Circle, MonitorUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Browser, browser } from "wxt/browser";
import type { Broadcast } from "../../capture/messages.ts";
import { Problem, sayProblem } from "../../capture/problem.ts";
import { removeVideo } from "../../capture/store.ts";
import {
  pickPicture,
  pickVoice,
  recordVideo,
  type VideoRecording,
} from "../../capture/video-recorder.ts";
import { ask, useElapsed, useLive } from "../../lib/ask.ts";

const FIREFOX = import.meta.env.FIREFOX;
const tabId = Number(new URLSearchParams(location.search).get("tab"));

type State = "ready" | "busy" | "recording" | "video_over";

const overText = {
  ended: "The video has ended. Everything else is still being recorded.",
  full: "The video has reached its largest size. Everything else is still being recorded.",
  failed: "The video stopped because of a problem. Everything else is still being recorded.",
};

export function VideoPage() {
  const [tab, setTab] = useState<Browser.tabs.Tab>();
  const [state, setState] = useState<State>("ready");
  const [voice, setVoice] = useState(false);
  const [pageSound, setPageSound] = useState(false);
  const [problem, setProblem] = useState("");
  const [over, setOver] = useState<keyof typeof overText>("ended");
  const [live] = useLive();
  const elapsed = useElapsed(live?.startedAt);
  const recording = useRef<VideoRecording>(undefined);
  const liveId = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    void browser.tabs.get(tabId).then(setTab, () => setTab(undefined));
  }, []);

  useEffect(() => {
    const listen = (message: Broadcast, _: unknown, reply: (answer: unknown) => void) => {
      const video = recording.current;
      if (message.type === "changed" && message.live) video?.setPaused(message.live.paused);
      if (message.type !== "finished" || !video) return undefined;
      // Tells the background that this page goes on by itself.
      reply(true);
      const { draftId } = message;
      void video.stop().then(async () => {
        recording.current = undefined;
        if (draftId) return location.replace(`/check.html?id=${draftId}`);
        await removeVideo(liveId.current);
        window.close();
      });
      return undefined;
    };
    browser.runtime.onMessage.addListener(listen as never);
    return () => browser.runtime.onMessage.removeListener(listen as never);
  }, []);

  useEffect(() => {
    // Closing this tab ends the video, and what is there until then is kept.
    const warn = (event: BeforeUnloadEvent) => {
      if (recording.current) event.preventDefault();
    };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);

  useEffect(() => {
    document.title =
      state === "recording" ? "● Recording · usetarsee" : "Record a video · usetarsee";
    if (state === "recording") heading.current?.focus();
  }, [state]);

  async function begin() {
    if (state !== "ready") return;
    setState("busy");
    setProblem("");
    const streams: MediaStream[] = [];
    let isLive = false;
    try {
      // First the picture, because the browser asks for it only right after the click.
      const picture = await pickPicture({ voice, pageSound });
      streams.push(picture);
      const spoken = voice ? await pickVoice() : undefined;
      if (spoken) streams.push(spoken);
      const started = await ask({ type: "start", tabId });
      if (started.problem || !started.live) throw new Problem(started.problem ?? "");
      isLive = true;
      const { id } = started.live;
      liveId.current = id;
      const video = recordVideo(id, picture, spoken, (why) => {
        setOver(why);
        setState("video_over");
      });
      recording.current = video;
      const answer = await ask({ type: "video_started", video: video.info });
      if (answer.problem) throw new Problem(answer.problem);
      setState("recording");
      const target = await browser.tabs.update(tabId, { active: true });
      if (target?.windowId) await browser.windows.update(target.windowId, { focused: true });
    } catch (error) {
      for (const stream of streams) for (const track of stream.getTracks()) track.stop();
      // The last piece must not be written after everything is deleted.
      await recording.current?.stop();
      recording.current = undefined;
      // QA asked for a video, so a recording without one must not go on unseen.
      if (isLive) await ask({ type: "discard" });
      setProblem(sayProblem(error));
      setState("ready");
    }
  }

  if (state === "recording" || state === "video_over") {
    return (
      <Frame>
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
          Recording{" "}
          <span role="timer" className="font-mono">
            {clock(elapsed)}
          </span>
        </h1>
        {state === "video_over" ? (
          <output className="block">{overText[over]}</output>
        ) : (
          <p>
            Keep this tab open. Go to the page with the bug and make it happen again. When you are
            done, press Stop here or in the usetarsee menu.
          </p>
        )}
        {live?.paused && (
          <Alert>
            <AlertTitle>Paused on another site</AlertTitle>
            <AlertDescription>
              The video is black and silent until you allow that site in the usetarsee menu.
            </AlertDescription>
          </Alert>
        )}
        <Button className="self-start" onClick={() => void ask({ type: "stop" })}>
          <Square aria-hidden className="fill-current" /> Stop and check
        </Button>
      </Frame>
    );
  }

  return (
    <Frame>
      <h1 className="text-3xl font-semibold">Record a video</h1>
      {FIREFOX ? <WindowHelp tab={tab} /> : <TabHelp tab={tab} />}
      <div className="space-y-4">
        <Toggle id="voice" label={captureText.voice} checked={voice} onChange={setVoice} />
        {!FIREFOX && (
          <Toggle
            id="sound"
            label="Add the sound of the page"
            checked={pageSound}
            onChange={setPageSound}
          />
        )}
      </div>
      <Button className="self-start" onClick={begin} aria-disabled={state === "busy"}>
        <Circle aria-hidden className="fill-current" />
        {state === "busy"
          ? "Waiting for your choice…"
          : FIREFOX
            ? "Choose the window"
            : "Choose the tab"}
      </Button>
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      )}
      <p className="text-muted-foreground text-sm">
        Passwords and other secrets can't be hidden in a video. You can watch it before you submit,
        and leave it out.
      </p>
    </Frame>
  );
}

const Frame = ({ children }: { children: React.ReactNode }) => (
  <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-6 p-6">
    {children}
  </main>
);

function Toggle({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

const TabName = ({ tab }: { tab: Browser.tabs.Tab | undefined }) => (
  <strong className="wrap-anywhere">{tab?.title || "the tab with the bug"}</strong>
);

function TabHelp({ tab }: { tab: Browser.tabs.Tab | undefined }) {
  return (
    <div className="space-y-3">
      <p>
        Your browser asks what to share. Pick the tab <TabName tab={tab} />.
      </p>
      <p>
        A window or the whole screen works too, but then the video can show your other tabs, apps
        and messages.
      </p>
    </div>
  );
}

/** Firefox cannot record one tab, and cannot tell us what QA picked. */
function WindowHelp({ tab }: { tab: Browser.tabs.Tab | undefined }) {
  const [moved, setMoved] = useState(false);
  async function move() {
    await browser.windows.create({ tabId });
    setMoved(true);
    // The new window opens in front of this page.
    const here = await browser.tabs.getCurrent();
    if (here?.windowId) await browser.windows.update(here.windowId, { focused: true });
  }
  return (
    <div className="space-y-4">
      <p>
        Firefox records a whole window, with every tab in it. So give <TabName tab={tab} /> a window
        of its own first.
      </p>
      {moved ? (
        <output className="block">The page has its own window now.</output>
      ) : (
        <Button variant="outline" onClick={move}>
          <AppWindow aria-hidden /> Move it to its own window
        </Button>
      )}
      <Alert>
        <MonitorUp aria-hidden />
        <AlertTitle>Pick one window, not your whole screen</AlertTitle>
        <AlertDescription>
          Firefox also offers the whole screen, and it can't tell us which one you picked. The whole
          screen shows your other apps and messages.
        </AlertDescription>
      </Alert>
    </div>
  );
}
