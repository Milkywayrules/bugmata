import { meQuery, queryClient } from "./queries.ts";

// Other tabs must not keep showing the person before.
const tabs = new BroadcastChannel("usetarsee-session");
tabs.addEventListener("message", () => location.reload());

function personChanged(): void {
  queryClient.clear();
  // A channel has no target origin. It never leaves this site.
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  tabs.postMessage("changed");
}

// Better Auth answers these calls. Nothing else in the app knows about it.
async function call(path: string, body: object): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("The server could not be reached. Check your connection and try again.");
  }
  if (response.ok) return;
  if (response.status === 429) throw new Error("Too many tries. Wait a while and try again.");
  if (response.status === 503) {
    throw new Error("The email could not be sent. Check the address, or try again later.");
  }
  if (response.status >= 500) throw new Error("Something went wrong on our side. Try again.");
  if (path === "update-user") throw new Error("This name does not work. Try another one.");
  if (path === "sign-out") throw new Error("Signing out did not work. Try again.");
  throw new Error(
    path === "sign-in/email-otp"
      ? "This code is wrong or too old. Check it, or ask for a new one in this browser."
      : "Check the email address and try again.",
  );
}

export const sendCode = (email: string) =>
  call("email-otp/send-verification-otp", { email, type: "sign-in" });

export async function signIn(email: string, code: string): Promise<void> {
  await call("sign-in/email-otp", { email, otp: code });
  personChanged();
}

export async function signOut(): Promise<void> {
  await call("sign-out", {});
  personChanged();
  // Known without asking, so a bad connection can't keep the old page on the screen.
  queryClient.setQueryData(meQuery.queryKey, null);
}

/** The name that teammates and invited people see. */
export async function saveName(name: string): Promise<void> {
  await call("update-user", { name });
  await queryClient.invalidateQueries({ queryKey: ["me"] });
}
