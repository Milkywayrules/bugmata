import { type Browser, browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import type { Answer, PageRequest, TabMessage } from "../capture/messages.ts";
import {
  addNewTab,
  addScreenshot,
  continueHere,
  discard,
  finish,
  greet,
  intend,
  inTurn,
  lookAtTab,
  permissionAnswered,
  recover,
  screenshotOnly,
  start,
  stateOf,
  take,
  videoStarted,
} from "../capture/recorder.ts";
import { sayProblem } from "../capture/problem.ts";
import { allowedSites, askForSite, siteOf } from "../capture/sites.ts";
import { type Live, readLive } from "../capture/store.ts";

const openPopup = () => browser.action.openPopup().catch(() => {});
const showProblem = ({ problem }: Answer) => {
  if (problem) void openPopup();
};
async function stop(): Promise<Partial<Answer>> {
  const draftId = await finish();
  return draftId ? { draftId } : {};
}
async function screenshot(tabId: number): Promise<Partial<Answer>> {
  if (!(await readLive())) return { draftId: await screenshotOnly(tabId) };
  await addScreenshot();
  return {};
}

export default defineBackground(() => {
  // Nothing works before this browser is connected, so start there.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === "install") void browser.runtime.openOptionsPage();
    if (reason === "update") void inTurn(recover);
  });
  browser.runtime.onStartup.addListener(() => void inTurn(recover));

  // Known without waiting, because the browser asks for a permission only right after a key press.
  let running: boolean | undefined;
  const note = (live: Live | undefined) => {
    running = live !== undefined;
  };
  const known = readLive().then(note, () => {});

  /** Every answer has the state, so that a page never shows an old one. */
  async function answer(work: () => Promise<Partial<Answer> | void>): Promise<Answer> {
    let more: Partial<Answer> = {};
    try {
      more = (await work()) ?? {};
    } catch (error) {
      more.problem = sayProblem(error);
    }
    const live = await readLive();
    note(live);
    return { ...more, live: stateOf(live) };
  }

  const fromPage: {
    [T in PageRequest["type"]]: (request: Extract<PageRequest, { type: T }>) => Promise<Answer>;
  } = {
    state: () => answer(async () => {}),
    intend: ({ intent }) => inTurn(() => answer(async () => void (await intend(intent)))),
    allowed: ({ granted }) => inTurn(() => answer(() => permissionAnswered(granted))),
    start: ({ tabId }) => inTurn(() => answer(async () => void (await start(tabId)))),
    video_started: ({ video }) =>
      inTurn(() => answer(async () => void (await videoStarted(video)))),
    // This one goes in turn by itself, in two parts.
    stop: () => answer(stop),
    sites_changed: () => inTurn(() => answer(continueHere)),
    discard: () => inTurn(() => answer(discard)),
    screenshot: ({ tabId }) => inTurn(() => answer(() => screenshot(tabId))),
  };

  browser.runtime.onMessage.addListener(
    (message: unknown, sender: Browser.runtime.MessageSender, reply: (answer: unknown) => void) => {
      if (sender.id !== browser.runtime.id) return undefined;
      const fail = (error: unknown) => {
        console.error(error);
        reply(null);
      };
      // Our scripts in a page may only say what happened there. A page that was taken
      // over must not be able to start or stop anything.
      if (!sender.url?.startsWith(browser.runtime.getURL("/"))) {
        const said = message as TabMessage;
        if (said.type === "hello") inTurn(() => greet(sender)).then(reply, fail);
        else if (said.type === "entries")
          inTurn(() => take(said, sender)).then(() => reply(true), fail);
        else return undefined;
        return true;
      }
      const request = message as PageRequest;
      if (!Object.hasOwn(fromPage, request.type)) return undefined;
      (fromPage[request.type] as (request: PageRequest) => Promise<Answer>)(request).then(
        reply,
        fail,
      );
      // Keeps the connection open until the answer is there.
      return true;
    },
  );

  browser.permissions.onAdded.addListener(
    () => void inTurn(() => answer(() => permissionAnswered(true))),
  );
  // QA took a permission back in the browser itself, so stop reading that site now.
  browser.permissions.onRemoved.addListener(() => void inTurn(() => answer(continueHere)));
  browser.tabs.onUpdated.addListener((tabId, { status }) => {
    if (status) void inTurn(() => lookAtTab(tabId, status));
  });
  browser.tabs.onCreated.addListener((tab) => void inTurn(() => addNewTab(tab.openerTabId)));
  browser.tabs.onRemoved.addListener((tabId) => {
    void readLive().then((live) => (live?.tabId === tabId ? answer(stop) : undefined));
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (!tab?.id) return;
    const tabId = tab.id;
    if (command === "screenshot") {
      void inTurn(() => answer(() => screenshot(tabId))).then(showProblem);
      return;
    }
    if (command !== "record") return;
    if (running !== undefined) return void startOrStop(tabId, tab.url);
    // This key press woke us. Without the right to the site, the popup has to ask then.
    void known.then(() => startOrStop(tabId, tab.url));
  });

  function startOrStop(tabId: number, url: string | undefined): void {
    if (running) {
      void answer(stop).then(showProblem);
      return;
    }
    const site = siteOf(url);
    if (!site) return void openPopup();
    const intent = { what: "record", tabId, site } as const;
    void inTurn(() => intend(intent));
    askForSite(site).then(
      (granted) => inTurn(() => answer(() => permissionAnswered(granted))).then(showProblem),
      // The browser wants a click for this question, unless it was answered before.
      async () => {
        if (!(await allowedSites()).includes(site)) return openPopup();
        return inTurn(() => answer(() => permissionAnswered(true))).then(showProblem);
      },
    );
  }
});
