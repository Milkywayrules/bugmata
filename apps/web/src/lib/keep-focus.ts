import { type FocusEvent, type RefObject, useEffect, useRef } from "react";

/**
 * Moves the focus to `fallback` when the element that had it goes away, for example
 * with its row. Give the answer to `onFocus` of the element around everything.
 */
export function useKeepFocus(fallback: RefObject<HTMLElement | null>) {
  const last = useRef<Element>(null);
  useEffect(() => {
    if (!last.current || last.current.isConnected) return;
    if (document.activeElement !== document.body) return;
    last.current = null;
    fallback.current?.focus({ preventScroll: true });
  });
  return (event: FocusEvent<HTMLElement>) => {
    // React also tells about a dialog, which looks after its own focus.
    if (event.currentTarget.contains(event.target)) last.current = event.target;
  };
}

/** For a page that can take the place of another one, together with what had the focus there. */
export function useTakeFocus(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    // A dialog that just went away gives the focus back first.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body) target.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
}
