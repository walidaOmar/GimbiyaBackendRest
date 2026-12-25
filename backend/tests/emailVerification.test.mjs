import assert from "node:assert/strict";
import {
  CODE_TTL_MS, RESEND_COOLDOWN_MS, newVerificationFields, retryableExpiry, resendDecision,
} from "../policy/emailVerification.v1.js";
import { deliverVerificationCode, deliverWelcomeEmail } from "../services/emailVerificationService.js";

const now = 1_700_000_000_000;

// A fresh code is 6 digits and lives 24 hours.
{
  const fields = newVerificationFields(() => 123456, now);
  assert.equal(fields.verificationToken, "123456");
  assert.equal(fields.verificationTokenExpiresAt, now + CODE_TTL_MS);
  for (const n of [100000, 999999]) assert.equal(newVerificationFields(() => n, now).verificationToken.length, 6);
}

// Resend decisions.
assert.equal(resendDecision(null, now), "SKIP");                                        // no such account
assert.equal(resendDecision({ isVerified: true }, now), "SKIP");                        // already verified
assert.equal(resendDecision({ isVerified: false }, now), "SEND");                       // no code on record
const justIssued = { isVerified: false, verificationTokenExpiresAt: now + CODE_TTL_MS };
assert.equal(resendDecision(justIssued, now + 1000), "COOLDOWN");                       // 1 s after issue
assert.equal(resendDecision(justIssued, now + RESEND_COOLDOWN_MS), "SEND");             // cooldown over
assert.equal(resendDecision({ isVerified: false, verificationTokenExpiresAt: now - 1 }, now), "SEND"); // expired code

// Failed delivery: the user may retry at once, and the code is still valid.
{
  const unsent = { isVerified: false, verificationTokenExpiresAt: retryableExpiry(now) };
  assert.equal(resendDecision(unsent, now), "SEND");
  assert.ok(unsent.verificationTokenExpiresAt > now, "code remains valid");
}

// Delivery never throws and reports the outcome.
{
  let called = null;
  assert.equal(await deliverVerificationCode("a@b.c", "123456", async (e, c) => { called = [e, c]; }), true);
  assert.deepEqual(called, ["a@b.c", "123456"]);
  const quiet = console.error; console.error = () => {};
  assert.equal(await deliverVerificationCode("a@b.c", "123456", async () => { throw new Error("mail down"); }), false);
  console.error = quiet;
}
// The welcome email is best effort too.
{
  assert.equal(await deliverWelcomeEmail("a@b.c", "Ada", async () => {}), true);
  const quiet = console.error; console.error = () => {};
  assert.equal(await deliverWelcomeEmail("a@b.c", "Ada", async () => { throw new Error("mail down"); }), false);
  console.error = quiet;
}
console.log("email verification tests passed");
