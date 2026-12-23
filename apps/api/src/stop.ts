/** Finishes the work at hand when the server is asked to stop, such as on a deploy. */
export function onStop(stop: () => Promise<void>, seconds = 20): void {
  let stopping = false;
  const handle = async () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), seconds * 1000).unref();
    await stop();
    process.exit(0);
  };
  process.on("SIGTERM", handle);
  process.on("SIGINT", handle);
  // A closed terminal.
  process.on("SIGHUP", handle);
}
