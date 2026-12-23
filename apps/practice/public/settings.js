import { find, isFixed, load, request, say } from "./lib.js";

find(".help").classList.toggle("moved", isFixed("covered-save"));
find("#shop-name").value = (await load("/api/settings")).shopName;
find("#settings").addEventListener("submit", async (event) => {
  event.preventDefault();
  await request("PUT", "/api/settings", { shopName: find("#shop-name").value });
  say("Saved.");
});
