/** Tries again until it works. After these minutes, the last error counts. */
export async function retry<T>(work: () => Promise<T>, minutes: number, pause = 2_000): Promise<T> {
  const end = Date.now() + minutes * 60_000;
  for (;;) {
    try {
      return await work();
    } catch (error) {
      if (Date.now() > end) throw error;
      await Bun.sleep(pause);
    }
  }
}
