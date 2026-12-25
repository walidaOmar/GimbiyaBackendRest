/**
 * Delivers a verification code without ever throwing.
 *
 * Why: the account already exists when we send the email. A mail outage must not turn
 * a successful signup into an error the user sees (they would retry and hit "already exists").
 */
import { sendVerificationEmail, sendWelcomeEmail } from "../mailtrap/emails.js";

/**
 * @param {string} email
 * @param {string} code
 * @param {(email: string, code: string) => Promise<void>} [send]  injected in tests
 * @returns {Promise<boolean>} true when the mail provider accepted the message
 */
export async function deliverVerificationCode(email, code, send = sendVerificationEmail) {
  try {
    await send(email, code);
    return true;
  } catch (error) {
    // Log the reason for operators; never return it to the client.
    console.error("[email-verification] delivery failed:", error.message);
    return false;
  }
}

/**
 * Sends the welcome email after a successful verification, without ever throwing.
 * Why: the account is already verified when this runs; a mail outage must not turn that success into an error.
 * @param {string} email
 * @param {string} name
 * @param {(email: string, name: string) => Promise<void>} [send]  injected in tests
 * @returns {Promise<boolean>}
 */
export async function deliverWelcomeEmail(email, name, send = sendWelcomeEmail) {
  try {
    await send(email, name);
    return true;
  } catch (error) {
    console.error("[email-verification] welcome email failed:", error.message);
    return false;
  }
}
