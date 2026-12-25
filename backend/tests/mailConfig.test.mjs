import assert from "node:assert/strict";
import { readMailConfig, mailConfigProblems } from "../mailtrap/mailConfig.js";

// Live mode is the default: no sandbox flag, no inbox id passed on.
{
  const c = readMailConfig({ MAILTRAP_TOKEN: "t" });
  assert.equal(c.sandbox, false);
  assert.equal(c.testInboxId, undefined);
  assert.deepEqual(c.sender, { email: "noreply@gimbiyamall.com", name: "Gimbiya Mall" });
}
// Only the exact string "true" turns sandbox on.
assert.equal(readMailConfig({ MAILTRAP_USE_SANDBOX: "yes" }).sandbox, false);
// Sandbox mode passes the inbox id as a number; a live config never does, even if the variable is still set.
assert.equal(readMailConfig({ MAILTRAP_USE_SANDBOX: "true", MAILTRAP_TEST_INBOX_ID: "3788398" }).testInboxId, 3788398);
assert.equal(readMailConfig({ MAILTRAP_USE_SANDBOX: "false", MAILTRAP_TEST_INBOX_ID: "3788398" }).testInboxId, undefined);
assert.equal(readMailConfig({ MAILTRAP_ACCOUNT_ID: "42" }).accountId, 42);
assert.equal(readMailConfig({}).accountId, undefined);
// Sender overrides.
assert.deepEqual(readMailConfig({ MAILTRAP_FROM_EMAIL: "hello@x.com", MAILTRAP_FROM_NAME: "X" }).sender, { email: "hello@x.com", name: "X" });

// Problems are reported, in plain words.
assert.equal(mailConfigProblems({ MAILTRAP_TOKEN: "t" }).length, 0);
assert.match(mailConfigProblems({})[0], /MAILTRAP_TOKEN/);
assert.match(mailConfigProblems({ MAILTRAP_TOKEN: "t", MAILTRAP_USE_SANDBOX: "true" })[0], /TEST_INBOX_ID/);
assert.ok(mailConfigProblems({ MAILTRAP_TOKEN: "t", MAILTRAP_USE_SANDBOX: "true", MAILTRAP_TEST_INBOX_ID: "1", NODE_ENV: "production" }).some((p) => /SANDBOX/.test(p)));
assert.equal(mailConfigProblems({ MAILTRAP_TOKEN: "t", MAILTRAP_USE_SANDBOX: "true", MAILTRAP_TEST_INBOX_ID: "1", NODE_ENV: "development" }).length, 0);
console.log("mail config tests passed");
