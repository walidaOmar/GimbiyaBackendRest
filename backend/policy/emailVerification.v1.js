/**
 * Email verification rules, version 1.
 *
 * PURE: no database, no mail client, no clock of its own (callers pass `now`),
 * so every rule here can be tested without any service running.
 *
 * Why a policy file: signup and "resend code" must follow the same rules
 * (code shape, lifetime, cooldown). Keeping them here stops the two from drifting apart.
 */

/** How long a verification code stays valid. */
export const CODE_TTL_MS = 24 * 60 * 60 * 1000;

/** Minimum gap between two codes for the same account. Mirrored in the frontend ResendCodeButton. */
export const RESEND_COOLDOWN_MS = 60 * 1000;

/**
 * Build the two fields stored on the user for a fresh code.
 * @param {(min: number, max: number) => number} randomInt  crypto.randomInt, injected so tests can fix it
 * @param {number} now  current time in ms
 * @returns {{ verificationToken: string, verificationTokenExpiresAt: number }}
 */
export function newVerificationFields(randomInt, now) {
  return {
    verificationToken: String(randomInt(100000, 1000000)), // always 6 digits
    verificationTokenExpiresAt: now + CODE_TTL_MS,
  };
}

/**
 * Expiry to store when the email could NOT be delivered.
 * The code stays valid, but it looks as if it was issued a cooldown ago,
 * so the user can ask for a new one straight away instead of waiting a minute for nothing.
 * @param {number} now
 */
export function retryableExpiry(now) {
  return now + CODE_TTL_MS - RESEND_COOLDOWN_MS - 1;
}

/**
 * Decide what a "resend code" request should do.
 * The caller answers identically for every outcome (no account enumeration).
 * @param {{ isVerified?: boolean, verificationTokenExpiresAt?: number } | null} user
 * @param {number} now
 * @returns {"SKIP" | "COOLDOWN" | "SEND"}
 *   SKIP: no such account, or already verified. COOLDOWN: a code was issued moments ago. SEND: issue a new code.
 */
export function resendDecision(user, now) {
  if (!user || user.isVerified) return "SKIP";
  const expiresAt = Number(user.verificationTokenExpiresAt) || 0;
  const issuedAt = expiresAt - CODE_TTL_MS;
  if (expiresAt && now - issuedAt < RESEND_COOLDOWN_MS) return "COOLDOWN";
  return "SEND";
}
