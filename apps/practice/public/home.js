import { find, request, say } from "./lib.js";

find("#reset").addEventListener("click", async () => {
  localStorage.clear();
  await request("POST", "/api/reset");
  say("Your copy of the shop is new again.");
});
