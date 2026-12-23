import { Button } from "@usetarsee/ui/button";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { type Connection, onConnectionChange, readConnection } from "../../lib/connection.ts";

/** Opens in a tab. A popup closes as soon as the browser asks for a permission. */
async function openConnectPage(): Promise<void> {
  await browser.runtime.openOptionsPage();
  window.close();
}

export function Popup() {
  const [connection, setConnection] = useState<Connection | null>();
  useEffect(() => {
    const read = () =>
      void readConnection()
        .catch(() => undefined)
        .then((saved) => setConnection(saved ?? null));
    read();
    return onConnectionChange(read);
  }, []);

  return (
    <main className="w-80 space-y-4 p-5" aria-busy={connection === undefined}>
      <h1 className="text-xl font-semibold">usetarsee</h1>
      {connection === null && (
        <>
          <p>Connect this browser to your project first.</p>
          <Button className="w-full" onClick={openConnectPage}>
            Connect
          </Button>
        </>
      )}
      {connection && (
        <>
          <p>
            Connected to <strong className="break-words">{connection.project.name}</strong>
          </p>
          <p className="text-muted-foreground text-sm">
            This version cannot record yet. That comes in the next one.
          </p>
          <Button variant="outline" className="w-full" onClick={openConnectPage}>
            Connection settings
          </Button>
        </>
      )}
    </main>
  );
}
