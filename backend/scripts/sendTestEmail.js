/**
 * Sends one real verification email through the app's own mail code, to prove the Mailtrap setup works.
 *
 * Usage:  npm run mail:test -- you@example.com
 *
 * It uses the same client, sender and template as the live signup flow, so a success here means signup emails will work too.
 */
import "dotenv/config";
import { sendVerificationEmail } from "../mailtrap/emails.js";
import { isMailSandbox, sender } from "../mailtrap/mailtrap.config.js";

const to = process.argv[2];
if (!to) {
  console.error("Usage: npm run mail:test -- recipient@example.com");
  process.exit(1);
}

console.log(`[mail:test] mode:   ${isMailSandbox ? "SANDBOX (captured in the test inbox, not delivered)" : "LIVE (delivered to the recipient)"}`);
console.log(`[mail:test] from:   ${sender.name} <${sender.email}>`);
console.log(`[mail:test] to:     ${to}`);

try {
  await sendVerificationEmail(to, "123456");
  console.log(isMailSandbox
    ? "[mail:test] Accepted. Open your Mailtrap Email Sandbox inbox to see the message."
    : "[mail:test] Accepted. Check https://mailtrap.io/sending/email_logs for the delivery status.");
} catch (error) {
  console.error(`[mail:test] FAILED: ${error.message}`);
  process.exitCode = 1;
}
