import { mkdir } from "node:fs/promises";
import { createTransport } from "nodemailer";
import type { ApiConfig } from "./config.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}
export type SendMail = (mail: Mail) => Promise<void>;

/** Any SMTP server works. In development, mail lands in a folder instead. */
export function createMailer(
  config: Pick<ApiConfig, "MAIL_FROM" | "SMTP_URL" | "MAIL_FOLDER">,
): SendMail {
  if (config.SMTP_URL) {
    const transport = createTransport(config.SMTP_URL, { from: config.MAIL_FROM });
    return async (mail) => {
      await transport.sendMail(mail);
    };
  }
  const folder = config.MAIL_FOLDER!;
  return async (mail) => {
    await mkdir(folder, { recursive: true });
    const file = `${folder}/${encodeURIComponent(mail.to)}.json`;
    await Bun.write(file, JSON.stringify(mail, null, 2));
  };
}
