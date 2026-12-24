import { reportTour } from "@usetarsee/ui/report-tour";
import type { TourResult } from "@usetarsee/ui/tour";
import { useSyncExternalStore } from "react";
import { useSeen } from "./seen.ts";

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
  const { isNew, hasChanged, remember } = useSeen(reportTour);
  return {
    isNew,
    /** They know an older version. Help shows a dot, and nothing opens by itself. */
    hasChanged,
    async remember({ outcome, lastStep }: TourResult) {
      // Nothing was shown, so there is nothing to remember.
      if (outcome !== "unavailable") await remember(outcome, lastStep);
    },
  };
}
