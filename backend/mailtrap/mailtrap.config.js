import { MailtrapClient } from "mailtrap";
import dotenv from "dotenv";
import { readMailConfig } from "./mailConfig.js";
import { createMailer } from "./mailer.js";

dotenv.config();

// All settings come from environment variables; see mailConfig.js for what each one means.
const config = readMailConfig();

const client = new MailtrapClient({
  token:       config.token,
  testInboxId: config.testInboxId, // only needed (and only used) in sandbox mode
  accountId:   config.accountId,   // optional; silences an SDK warning in sandbox mode
});

// Same `.send(mail)` call the rest of the app already uses; sandbox or live is decided inside.
export const mailtrapClient = createMailer({ client, sandbox: config.sandbox });

export const sender = config.sender;

/** True when messages are captured in a test inbox instead of being delivered. */
export const isMailSandbox = config.sandbox;
