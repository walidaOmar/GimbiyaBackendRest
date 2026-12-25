/**
 * Reads the mail settings from environment variables and checks them.
 *
 * PURE: takes the environment as an argument, touches no network and no file, so it is easy to test.
 * The Mailtrap client in mailtrap.config.js and the startup check in utils/envGuard.js both use it,
 * so the rules live in exactly one place.
 *
 * Variables (set them in .env locally and in the host's dashboard in production; never commit them):
 *   MAILTRAP_TOKEN          API token. Use a SEPARATE token for sandbox and for live sending.
 *   MAILTRAP_USE_SANDBOX    "true" = messages are captured in a Mailtrap test inbox and NOT delivered.
 *                           Anything else = live sending to real recipients.
 *   MAILTRAP_TEST_INBOX_ID  Number of the test inbox. Required only when MAILTRAP_USE_SANDBOX=true.
 *   MAILTRAP_ACCOUNT_ID     Optional. Your Mailtrap account number; only silences an SDK warning in sandbox mode.
 *   MAILTRAP_FROM_EMAIL     Sender address. For live sending it must belong to a domain verified in Mailtrap.
 *   MAILTRAP_FROM_NAME      Sender display name.
 */

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ token?: string, sandbox: boolean, testInboxId?: number, accountId?: number,
 *             sender: { email: string, name: string } }}
 */
export function readMailConfig(env = process.env) {
  const sandbox = env.MAILTRAP_USE_SANDBOX === "true";
  const inboxId = Number(env.MAILTRAP_TEST_INBOX_ID);
  const accountId = Number(env.MAILTRAP_ACCOUNT_ID);
  return {
    token: env.MAILTRAP_TOKEN || undefined,
    sandbox,
    // Only meaningful in sandbox mode, so a stale value never leaks into a live configuration.
    testInboxId: sandbox && Number.isInteger(inboxId) && inboxId > 0 ? inboxId : undefined,
    accountId: Number.isInteger(accountId) && accountId > 0 ? accountId : undefined,
    sender: {
      email: env.MAILTRAP_FROM_EMAIL || "noreply@gimbiyamall.com",
      name: env.MAILTRAP_FROM_NAME || "Gimbiya Mall",
    },
  };
}

/**
 * Human-readable problems with the mail settings (empty list = nothing wrong we can detect).
 * @param {Record<string, string | undefined>} [env]
 * @returns {string[]}
 */
export function mailConfigProblems(env = process.env) {
  const config = readMailConfig(env);
  const problems = [];
  if (!config.token) problems.push("MAILTRAP_TOKEN is not set: no email can be sent.");
  if (config.sandbox && !config.testInboxId) {
    problems.push("MAILTRAP_USE_SANDBOX=true needs MAILTRAP_TEST_INBOX_ID (the numeric id of the test inbox).");
  }
  if (config.sandbox && env.NODE_ENV === "production") {
    problems.push("Mail is in SANDBOX mode: messages are captured in a Mailtrap test inbox and are NOT delivered to real users.");
  }
  return problems;
}
