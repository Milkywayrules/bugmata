import { find, load, request, say } from "./lib.js";

find("#sign-in").addEventListener("submit", async (event) => {
  event.preventDefault();
  const answer = await request("POST", "/api/sign-in", {
    email: find("#email").value,
    password: find("#password").value,
  });
  if (!answer.ok) return say("The email or password is wrong.");
  const { token } = JSON.parse(answer.text);
  // Careless on purpose: real apps leave tokens in the console and in storage.
  console.log("signed in with", token);
  localStorage.setItem("practice_token", token);
  const { name } = await load("/api/me");
  say(`You are signed in as ${name}.`);
});
