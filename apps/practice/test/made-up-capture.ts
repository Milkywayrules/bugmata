import type { CaptureInput } from "@usetarsee/contract";
import { sampleCapture } from "@usetarsee/contract/samples";
import type { Bug } from "../src/bugs.ts";

/** A capture that holds exactly the evidence that a bug asks for, as if somebody had recorded it. */
export function madeUpCapture({ evidence, page }: Bug) {
  return {
    ...sampleCapture,
    client_id: crypto.randomUUID(),
    page: { url: `https://shop.example${page.split("?")[0]}`, title: "Practice Roastery" },
    environment: { ...sampleCapture.environment, timezone: "Asia/Jakarta", viewport: [700, 600] },
    steps: evidence.actions.map((action, i) => ({
      t_ms: i * 100,
      action,
      ...(action === "click" && evidence.pressed),
    })),
    network: (evidence.requests ?? []).flatMap(({ method, path, status, times }) =>
      Array.from({ length: times }, (_, i) => ({
        id: i + 1,
        start_ms: i * 10,
        // Later requests end earlier, as in a search that was overtaken.
        end_ms: 1000 - i * 10,
        method,
        url: `${path}?q=[masked]`,
        status,
      })),
    ),
    logs: evidence.error
      ? [
          {
            t_ms: 0,
            kind: "exception",
            text: `${evidence.error}: something`,
            truncated: false,
          } as const,
        ]
      : [],
  } satisfies CaptureInput;
}
