import { queryClient } from "./queries.ts";

// Better Auth answers these three calls. Nothing else in the app knows about it.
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
  if (response.status === 429) throw new Error("Too many tries. Wait a minute and try again.");
  if (response.status >= 500) throw new Error("Something went wrong on our side. Try again.");
  throw new Error(
    path === "sign-in/email-otp"
      ? "This code is wrong or too old. Check it, or ask for a new one."
      : "Check the email address and try again.",
  );
}

export const sendCode = (email: string) =>
  call("email-otp/send-verification-otp", { email, type: "sign-in" });

export async function signIn(email: string, code: string): Promise<void> {
  await call("sign-in/email-otp", { email, otp: code });
  // Nothing from the person before may stay on screen.
  queryClient.clear();
}

export async function signOut(): Promise<void> {
  await call("sign-out", {});
  queryClient.clear();
}
