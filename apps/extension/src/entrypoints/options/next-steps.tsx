import { buttonVariants } from "@usetarsee/ui/button";
import { cn } from "@usetarsee/ui/cn";
import { extensionWelcomeText as text } from "@usetarsee/ui/text";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

const HOW_TO_PIN = import.meta.env.FIREFOX ? text.pin.firefox : text.pin.chrome;
/** A setting of the build, because that page does not exist everywhere. */
const PRACTICE_URL: string | undefined = import.meta.env["VITE_PRACTICE_URL"];

/** Whether the button is on the toolbar, or undefined when the browser does not say. */
function usePinned(): boolean | undefined {
  const [pinned, setPinned] = useState<boolean>();
  useEffect(() => {
    const read = () =>
      void browser.action
        .getUserSettings()
        .then(({ isOnToolbar }) => setPinned(isOnToolbar))
        .catch(() => {});
    read();
    // The person pins it in a menu of the browser, over this page. Only some
    // versions report the change, so the page also asks when it is used again.
    const changes = browser.action.onUserSettingsChanged;
    changes?.addListener(read);
    window.addEventListener("focus", read);
    return () => {
      changes?.removeListener(read);
      window.removeEventListener("focus", read);
    };
  }, []);
  return pinned;
}

/** What to do after connecting. It has no end, because the page also holds the settings. */
export function NextSteps() {
  const pinned = usePinned();
  return (
    <div className="space-y-5 border-t pt-6">
      <section className="space-y-1">
        <h2 className="text-lg font-bold">{text.pin.title}</h2>
        <output className="block">
          {pinned ? (
            <span className="text-success flex items-center gap-2">
              <Check aria-hidden className="size-4 shrink-0" />
              {text.pin.done}
            </span>
          ) : (
            HOW_TO_PIN
          )}
        </output>
      </section>
      <section className="space-y-1">
        <h2 className="text-lg font-bold">{text.record.title}</h2>
        <p>{text.record.text}</p>
        {PRACTICE_URL && (
          <>
            <p className="text-muted-foreground text-sm">{text.record.practice}</p>
            <a
              href={PRACTICE_URL}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "outline" }), "mt-2")}
            >
              {text.record.action}
              <span className="sr-only">(opens a new tab)</span>
            </a>
          </>
        )}
      </section>
    </div>
  );
}
