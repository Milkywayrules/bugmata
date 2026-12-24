/** Counts for the page that records a video. The browser slows the timers of a page in the back. */
addEventListener("message", ({ data }: MessageEvent<{ id: number; ms: number }>) => {
  setTimeout(() => postMessage(data.id), data.ms);
});
