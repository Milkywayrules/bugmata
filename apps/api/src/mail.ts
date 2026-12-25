import { mkdir } from "node:fs/promises";
import { createTransport } from "nodemailer";
import type { ApiConfig } from "./config.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}
export type SendMail = (mail: Mail) => Promise<void>;

/**
 * The mail server says that this mailbox does not exist or takes no mail. Any other
 * refusal, such as of our own address, is about us, and someone must look at it.
 */
export const isRefusedAddress = (message: string) => /refused this address: 5\d\d$/.test(message);

/** Any SMTP server works. In development, mail lands in a folder instead. */
export function createMailer(
  config: Pick<ApiConfig, "MAIL_FROM" | "MAIL_SMTP_URL" | "MAIL_FOLDER">,
): SendMail {
  if (config.MAIL_SMTP_URL) {
    const transport = createTransport(config.MAIL_SMTP_URL, { from: config.MAIL_FROM });
    return async (mail) => {
      try {
        await transport.sendMail(mail);
      } catch (error) {
        // The server's own words often quote the address, and this ends up in the log.
        // So the original error is left out on purpose.
        const {
          code,
          responseCode,
          command,
          response = "",
        } = error as {
          code?: string;
          responseCode?: number;
          command?: string;
          response?: string;
        };
        // Servers refuse a sender at this step too. Only the second number tells them apart.
        const isMailbox = /^5\d\d[ -]5\.(1\.([123]|10)|2\.\d+)\b/.test(response);
        const what = command === "RCPT TO" && isMailbox ? "refused this address" : "refused";
        // oxlint-disable-next-line preserve-caught-error
        throw new Error(`The mail server ${what}: ${responseCode ?? code ?? "no reason given"}`);
      }
    };
  }
  const folder = config.MAIL_FOLDER!;
  return async (mail) => {
    await mkdir(folder, { recursive: true });
    const file = `${folder}/${encodeURIComponent(mail.to)}.json`;
    await Bun.write(file, JSON.stringify(mail, null, 2));
  };
}
