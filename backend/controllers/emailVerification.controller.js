/**
 * POST /api/auth/resend-verification
 * Issues a new verification code for an unverified account.
 */
import crypto from "crypto";
import { User } from "../models/user.model.js";
import { newVerificationFields, resendDecision, retryableExpiry } from "../policy/emailVerification.v1.js";
import { deliverVerificationCode } from "../services/emailVerificationService.js";

// One answer for every outcome so the endpoint cannot be used to discover which emails have accounts.
const NEUTRAL_MESSAGE = "If this account still needs verification, a new code has been sent.";

/**
 * Request a fresh verification code without revealing whether an account exists.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @returns {Promise<import("express").Response>}
 */
export const resendVerification = async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.toLowerCase().trim() : "";
  if (!email) {
    return res.status(400).json({ success: false, message: "Email is required" });
  }

  try {
    const user = await User.findOne({ email });
    const now = Date.now();

    if (resendDecision(user, now) === "SEND") {
      Object.assign(user, newVerificationFields(crypto.randomInt, now));
      const delivered = await deliverVerificationCode(user.email, user.verificationToken);
      // If delivery failed, allow an immediate retry instead of starting a cooldown for nothing.
      if (!delivered) user.verificationTokenExpiresAt = retryableExpiry(now);
      await user.save();
    }

    return res.status(200).json({ success: true, message: NEUTRAL_MESSAGE });
  } catch (error) {
    console.error("[resendVerification]", error);
    return res.status(500).json({ success: false, message: "We could not send a new code. Please try again." });
  }
};
