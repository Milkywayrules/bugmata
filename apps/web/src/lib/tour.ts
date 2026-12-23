import { useSyncExternalStore } from "react";

// Help is in the frame and the tour is on the page, so what they share lives here.
let open = false;
let offered = true;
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

/** Until the API remembers a person's tours, one answer counts for as long as the app is open. */
export const isTourOffered = () => offered;
export const answerTourOffer = () => {
  offered = false;
};
