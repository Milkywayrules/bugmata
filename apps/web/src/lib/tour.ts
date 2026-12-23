import { saveTour } from "@usetarsee/contract/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { reportTour } from "@usetarsee/ui/report-tour";
import type { TourResult } from "@usetarsee/ui/tour";
import { useSyncExternalStore } from "react";
import { meQuery } from "./queries.ts";

// Help is in the frame and the tour is on the page, so what they share lives here.
let open = false;
const listeners = new Set<() => void>();

function set(next: boolean): boolean {
  if (open === next) return false;
  open = next;
  for (const listener of listeners) listener();
  return true;
}

/** Call it from a click, never by itself. */
export const openTour = () => set(true);
/** Says whether a tour was open. */
export const closeTour = () => set(false);

export const useTourOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
  );

/** What this person did with the report tour, on any of their devices. */
export function useTourMemory() {
  const client = useQueryClient();
  const me = useQuery(meQuery).data;
  const seen = me?.tours.find(({ id }) => id === reportTour.id);
  return {
    isNew: me != null && !seen,
    /** They know an older version. Help shows a dot, and nothing opens by itself. */
    hasChanged: seen !== undefined && seen.version < reportTour.version,
    async remember({ outcome, lastStep }: TourResult) {
      const { id, version } = reportTour;
      // Nothing was shown, or they take a tour again that they completed before.
      if (outcome === "unavailable") return;
      if (seen?.outcome === "completed" && seen.version === version) return;
      const put = (tour: NonNullable<typeof seen>) =>
        client.setQueryData(
          meQuery.queryKey,
          (now) => now && { ...now, tours: [...now.tours.filter((one) => one.id !== id), tour] },
        );
      const last_step = lastStep ?? null;
      put({ id, version, outcome, last_step, at: new Date().toISOString() });
      try {
        put(await saveTour(id, { version, outcome, ...(lastStep && { last_step: lastStep }) }));
      } catch {
        // Not worth a message. At worst, the offer comes back once on a later visit.
      }
    },
  };
}
