import { find, isFixed, say } from "./lib.js";

// The shop's clock stands still, so that the bug does not go away with time.
const now = { month: 12, year: 26 };

find("#card").addEventListener("submit", (event) => {
  event.preventDefault();
  const expiry = find("#expiry").value;
  const match = /^(0[1-9]|1[0-2])\/(\d\d)$/.exec(expiry);
  if (!match) return say("Enter the expiry as MM/YY.");
  const [month, year] = [Number(match[1]), Number(match[2])];
  const expired = isFixed("valid-card-refused")
    ? year * 12 + month < now.year * 12 + now.month
    : expiry < `${now.month}/${now.year}`;
  say(expired ? "This card has expired." : "The card was accepted.");
});
