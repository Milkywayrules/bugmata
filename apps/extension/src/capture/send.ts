import {
  ALREADY_UPLOADED,
  type CaptureInput,
  captureSchema,
  MASKED,
  MAX_SCREENSHOT_BYTES,
  NEVER_COLLECTED,
  type NewAsset,
  type NetworkRequest,
  type Step,
} from "@bugmata/contract";
import { ApiError, completeAsset, createReport } from "@bugmata/contract/client";
import { clientFor, type Connection, readConnection } from "../lib/connection.ts";
import type { Hidden } from "./messages.ts";
import { flatten } from "./picture.ts";
import { Problem } from "./problem.ts";
import {
  type Draft,
  forget,
  listShots,
  readFiles,
  readVideo,
  saveDraft,
  saveFiles,
  type Shot,
} from "./store.ts";
import { withoutSound } from "./video-file.ts";

export type Words = Draft["words"];

/** After this long without a sign of life, a request is dead. */
const SILENCE = 60_000;

/** The options that QA can reveal, by the key of the step. */
export type Choices = ReadonlyMap<string, string>;

/**
 * What a report that may have reached the server holds. It goes out again as it is, so
 * the check page has to show these, also when the browser has forgotten the options.
 */
export function sentChoices(draft: Draft): Map<string, string> {
  const { capture } = draft.sent!.body as { capture: CaptureInput };
  const gone = new Set(draft.out.entries);
  const steps = (draft.entries ?? []).filter(({ kind, key }) => kind === "step" && !gone.has(key));
  return new Map(
    steps.flatMap(({ key }, at) => {
      const chosen = capture.steps?.[at]?.chosen;
      return chosen ? [[key, chosen]] : [];
    }),
  );
}

/** A step as the report will hold it. Hiding the name of a dropdown hides its option too. */
export function stepOf(step: Step, nameHidden: boolean, chosen: string | undefined): Step {
  if (nameHidden && step.name !== undefined) {
    const { name: _, ...others } = step;
    return { ...others, name_removed: true };
  }
  if (!chosen || step.action !== "select") return step;
  const { value: _, ...others } = step;
  return { ...others, chosen };
}

/** Everything that the report will hold, without the files. It is also what the check page shows. */
export function captureOf(draft: Draft, assets: NewAsset[], choices: Choices): CaptureInput {
  const { capture, entries, out } = draft;
  const video = out.video ? undefined : draft.video;
  const hidden = new Set(draft.hiddenNames);
  const revealed = new Set(draft.revealed);
  const gone = new Set(out.entries);
  const removed = {
    steps: 0,
    requests: 0,
    logs: 0,
    screenshots: out.shots.length,
    video: out.video,
    sound: out.sound && !out.video,
  };
  const removedNames = { step: "steps", request: "requests", log: "logs" } as const;
  const steps: Step[] = [];
  const network: NetworkRequest[] = [];
  const logs: NonNullable<CaptureInput["logs"]> = [];
  const redactions = { headers: 0, inputs: 0, urls: 0, secrets_in_text: 0 };
  for (const entry of entries ?? []) {
    if (gone.has(entry.key)) {
      removed[removedNames[entry.kind]] += 1;
      continue;
    }
    const count: Hidden = entry.hidden;
    redactions.headers += count.headers;
    redactions.inputs += count.inputs;
    redactions.urls += count.urls;
    redactions.secrets_in_text += count.secrets;
    if (entry.kind === "log") logs.push(entry.data);
    if (entry.kind === "request") network.push({ ...entry.data, id: network.length + 1 });
    if (entry.kind === "step") {
      const chosen = revealed.has(entry.key) ? choices.get(entry.key) : undefined;
      const step = stepOf(entry.data, hidden.has(entry.key), chosen);
      if (step.chosen && !step.chosen.includes(MASKED) && count.inputs > 0) redactions.inputs -= 1;
      steps.push(step);
    }
  }
  redactions.urls += capture.page.url.split(MASKED).length - 1;

  const recorded = entries !== null;
  const shots = assets.some(({ kind }) => kind === "screenshot");
  const missing = new Set<CaptureInput["not_captured"][number]>([
    ...capture.not_captured,
    ...NEVER_COLLECTED,
  ]);
  if (capture.page.missing_frames?.length) missing.add("frames");
  if (!recorded) for (const name of ["steps", "network", "logs"] as const) missing.add(name);
  if (!shots && removed.screenshots === 0) missing.add("screenshot");
  if (!video && !removed.video) missing.add("video");
  // Both sounds are one in the file, so they leave together.
  if (!draft.video?.microphone) missing.add("microphone");
  if (!draft.video?.page_sound) missing.add("page_sound");
  return {
    ...capture,
    page: { ...capture.page, ...(draft.titleHidden && { title: "" }) },
    not_captured: [...missing],
    redactions,
    removed,
    steps: recorded ? steps : null,
    network: recorded ? network : null,
    logs: recorded ? logs : null,
    assets,
  };
}

async function fileOf(shot: Shot, last: number): Promise<{ blob: Blob; asset: NewAsset }> {
  const blob = await flatten(shot.blob, shot.marks, MAX_SCREENSHOT_BYTES);
  const asset = {
    kind: "screenshot" as const,
    media_type: blob.type as "image/png",
    bytes: blob.size,
    taken_ms: Math.min(shot.taken_ms, last),
  };
  return { blob, asset };
}

/** Fixes what will be sent, with the boxes burned into the pictures. */
async function seal(draft: Draft, choices: Choices, connection: Connection): Promise<Draft> {
  const files: Blob[] = [];
  const assets: NewAsset[] = [];
  for (const shot of await listShots(draft.id)) {
    if (draft.out.shots.includes(shot.key)) continue;
    const { blob, asset } = await fileOf(shot, draft.capture.duration_ms);
    files.push(blob);
    assets.push(asset);
  }
  const recorded = draft.video && !draft.out.video ? await readVideo(draft.id) : undefined;
  if (draft.video && recorded) {
    const { sound } = draft.out;
    const video = sound ? await withoutSound(recorded) : recorded;
    const { startedAt, surface, microphone, page_sound, duration_ms, media_type } = draft.video;
    const began = startedAt - Date.parse(draft.capture.captured_at);
    files.push(video);
    assets.push({
      kind: "video",
      media_type,
      bytes: video.size,
      started_ms: Math.max(0, Math.round(began)),
      duration_ms,
      surface,
      microphone: microphone && !sound,
      page_sound: page_sound && !sound,
    });
  }
  const capture = captureOf(draft, assets, choices);
  const checked = captureSchema.safeParse(capture);
  if (!checked.success) {
    console.error(checked.error);
    const [issue] = checked.error.issues;
    throw new Problem(
      issue?.code === "custom"
        ? "There is nothing left to send. Keep at least one step, screenshot or video."
        : "Something in this recording can't be sent. Remove what looks odd and try again.",
    );
  }
  // What our own rules give, so that the server gets exactly what QA saw here.
  const body = { ...draft.words, capture: checked.data };
  await saveFiles(draft.id, files);
  return { ...draft, sent: { projectId: connection.project.id, body, files: {} } };
}

export interface Sent {
  number: number;
  url: string;
  project: string;
}

/** `share` goes from 0 to 1. */
export type OnProgress = (share: number) => void;

/**
 * Sends a draft, and can be repeated until it works. The server knows a capture
 * by its id, so it never makes two reports of one.
 */
export async function send(draft: Draft, choices: Choices, onProgress: OnProgress): Promise<Sent> {
  const connection = await readConnection();
  if (!connection) {
    throw new Problem("This browser is no longer connected. Connect it again, then submit.");
  }
  if (draft.sent && draft.sent.projectId !== connection.project.id) {
    throw new Problem("You started to submit this to another project. Connect to that one again.");
  }
  const sealed = draft.sent ? draft : await seal(draft, choices, connection);
  // Before the first byte leaves. From here on the server may have it.
  if (!draft.sent) await saveDraft(sealed);
  const client = clientFor(connection);

  let answer: Awaited<ReturnType<typeof createReport>>;
  try {
    answer = await createReport(connection.project.id, sealed.sent!.body as never, {
      client: { ...client, timeout: SILENCE },
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // A clear no means that the server kept nothing of this try, so QA can change the draft again.
    // After an earlier try that got no answer, only a no to the content itself is clear.
    const { status } = error;
    if (draft.sent ? [400, 413, 422].includes(status) : status >= 400 && status < 500) {
      const { sent: _, ...open } = sealed;
      // An earlier try may have made a report, even one that somebody has deleted since.
      await saveDraft(draft.sent ? { ...open, reported: true } : open);
    }
    if (status === 401) {
      throw new Problem("This browser is no longer connected. Connect it again, then submit.");
    }
    throw error;
  }

  const files = await readFiles(draft.id);
  // Written down first, because only these ids can tell later if a file arrived.
  const ids = { ...sealed.sent!.files };
  for (const { index, asset_id } of answer.uploads) ids[index] = asset_id;
  await saveDraft({ ...sealed, sent: { ...sealed.sent!, files: ids } });
  const offered = new Set(answer.uploads.map(({ index }) => index));
  for (const at of files.keys()) {
    if (!offered.has(at)) await expectArrived(ids[at], client, sealed, answer.report.number);
  }
  const all = files.reduce((sum, file) => sum + file.size, 0) || 1;
  let done = all - answer.uploads.reduce((sum, { index }) => sum + (files[index]?.size ?? 0), 0);
  onProgress(done / all);
  for (const { asset_id, index, method, url, headers } of answer.uploads) {
    const file = files[index]!;
    const before = done;
    const status = await upload(method, url, headers, file, (sent) =>
      onProgress((before + sent) / all),
    );
    // It may have arrived before, when only the answer was lost.
    if (status !== ALREADY_UPLOADED && (status < 200 || status >= 300)) {
      throw new ApiError(status, "unexpected_answer", "The storage did not take a file.");
    }
    await completeAsset(asset_id, { client });
    done += file.size;
    onProgress(done / all);
  }
  await forget(draft.id, false);
  return {
    number: answer.report.number,
    url: `${connection.server}/reports/${answer.report.id}`,
    project: connection.project.name,
  };
}

/**
 * The server offers no upload for a file that it has, and none after a day for a
 * file that never came. Only the first is good, so ask before anything is deleted.
 */
async function expectArrived(
  id: string | undefined,
  client: ReturnType<typeof clientFor>,
  draft: Draft,
  report: number,
): Promise<void> {
  try {
    if (id) return void (await completeAsset(id, { client }));
  } catch (error) {
    // Any other answer, such as a token that ended, says nothing about the file.
    if (!(error instanceof ApiError) || ![404, 409].includes(error.status)) throw error;
  }
  // The server knows a capture by its id, so with a new one it takes the files again.
  const { sent: _, ...open } = draft;
  await saveDraft({
    ...open,
    reported: true,
    capture: { ...open.capture, client_id: crypto.randomUUID() },
  });
  throw new Problem(
    `Report number ${report} arrived without its pictures or video, and it is too late to add them. Everything is still here. Press Submit to send it as a new report, then close number ${report}.`,
  );
}

/** `fetch` cannot tell how much of a file has gone out. */
function upload(
  method: string,
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onSent: (bytes: number) => void,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    let quiet = setTimeout(() => request.abort(), SILENCE);
    request.upload.addEventListener("progress", ({ loaded }) => {
      // A slow line is fine, a dead one is not.
      clearTimeout(quiet);
      quiet = setTimeout(() => request.abort(), SILENCE);
      onSent(loaded);
    });
    request.addEventListener("loadend", () => {
      clearTimeout(quiet);
      if (request.status) resolve(request.status);
      else reject(new ApiError(0, "unreachable", "The storage could not be reached."));
    });
    request.send(file);
  });
}
