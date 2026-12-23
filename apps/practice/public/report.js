import { find, load, say } from "./lib.js";

find("#export").addEventListener("click", async () => {
  say("Preparing…");
  const { rows } = await load("/api/report");
  say(`${rows.length} rows are ready.`);
});
