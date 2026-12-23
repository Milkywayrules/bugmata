import type { Auth } from "./auth.ts";
import type { ApiConfig } from "./config.ts";
import type { Database } from "./db/client.ts";
import type { SendMail } from "./mail.ts";
import type { Storage } from "./storage.ts";

export interface Services {
  config: ApiConfig;
  db: Database;
  auth: Auth;
  storage: Storage;
  sendMail: SendMail;
}
