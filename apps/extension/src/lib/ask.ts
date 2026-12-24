import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import type { Answer, Broadcast, LiveState, PageRequest } from "../capture/messages.ts";

/** Asks the background to do something, and gets the state after it. */
export async function ask(request: PageRequest): Promise<Answer> {
  const answer = (await browser.runtime.sendMessage(request)) as Answer | null | undefined;
  return answer ?? { live: null, problem: "Something went wrong. Please try again." };
}

/** What is being recorded now, kept up to date. Undefined until we know. */
export function useLive(): [LiveState | null | undefined, (live: LiveState | null) => void] {
  const [live, setLive] = useState<LiveState | null>();
  useEffect(() => {
    void ask({ type: "state" }).then((answer) => setLive(answer.live));
    const listen = (message: Broadcast) => {
      if (message.type === "changed") setLive(message.live);
      return undefined;
    };
    browser.runtime.onMessage.addListener(listen);
    return () => browser.runtime.onMessage.removeListener(listen);
  }, []);
  return [live, setLive];
}

/** Milliseconds since a moment, once a second. */
export function useElapsed(since: number | undefined): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (since === undefined) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return since === undefined ? 0 : Math.max(0, now - since);
}
