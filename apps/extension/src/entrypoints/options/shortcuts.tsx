import { Button } from "@usetarsee/ui/button";
import { Kbd } from "@usetarsee/ui/kbd";
import { extensionWelcomeText } from "@usetarsee/ui/text";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";

const text = extensionWelcomeText.shortcuts;
/** The names are those of the commands in wxt.config.ts. */
const COMMANDS = [
  ["_execute_action", text.open],
  ["record", text.record],
  ["screenshot", text.screenshot],
] as const;

/** The keys of each command, or undefined until the browser told them. */
function useKeys(): Map<string, string[]> | undefined {
  const [keys, setKeys] = useState<Map<string, string[]>>();
  useEffect(() => {
    const read = () =>
      void browser.commands
        .getAll()
        .then((all) =>
          setKeys(new Map(all.map(({ name, shortcut }) => [name ?? "", keysOf(shortcut)]))),
        )
        .catch(() => {});
    read();
    // The person changes them in a page of the browser, and then comes back here.
    window.addEventListener("focus", read);
    // With the address bar in use, coming back gives the page no focus.
    document.addEventListener("visibilitychange", read);
    return () => {
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  return keys;
}

/**
 * Chrome on a Mac writes ⌥⇧U, and every other browser writes Alt+Shift+U. Firefox
 * calls the Control key of a Mac MacCtrl, which is on no keyboard.
 */
function keysOf(shortcut = ""): string[] {
  if (shortcut.includes("+")) return shortcut.replace("MacCtrl", "Control").split("+");
  return shortcut.match(/[⌃⌥⇧⌘]|[^⌃⌥⇧⌘]+/g) ?? [];
}

function openSettings() {
  if (import.meta.env.FIREFOX) {
    // Only Firefox has this, so the types of Chrome do not know it.
    const commands = browser.commands as unknown as { openShortcutSettings(): Promise<void> };
    return commands.openShortcutSettings();
  }
  return browser.tabs.create({ url: "chrome://extensions/shortcuts" });
}

/** The keys that the browser really gave us, which can differ from the ones we asked for. */
export function Shortcuts() {
  const keys = useKeys();
  if (!keys) return null;
  const isMissing = COMMANDS.some(([name]) => !keys.get(name)?.length);
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{text.title}</h2>
      <dl className="grid gap-2">
        {COMMANDS.map(([name, label]) => (
          <div key={name} className="flex items-center justify-between gap-6">
            <dt>{label}</dt>
            <dd className="flex items-center gap-1">
              {keys.get(name)?.length
                ? keys.get(name)!.map((key) => <Kbd key={key}>{key}</Kbd>)
                : text.none}
            </dd>
          </div>
        ))}
      </dl>
      {isMissing && <p>{text.missing}</p>}
      <Button variant="outline" onClick={() => void openSettings()}>
        {text.change}
        <span className="sr-only"> (opens a new tab)</span>
      </Button>
    </section>
  );
}
