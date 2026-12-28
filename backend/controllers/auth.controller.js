import bcryptjs from "bcryptjs";
import crypto    from "crypto";

import { generateTokenAndSetCookie } from "../utils/generateTokenAndSetCookie.js";
import {
  sendPasswordResetEmail,
  sendResetSuccessEmail,
} from "../mailtrap/emails.js";
import { User, NIGERIAN_STATES } from "../models/user.model.js";
import { newVerificationFields, retryableExpiry } from "../policy/emailVerification.v1.js";
import { deliverVerificationCode, deliverWelcomeEmail } from "../services/emailVerificationService.js";

// ── SIGNUP ────────────────────────────────────────────────────────────────────
// Public signup is limited to consumer accounts; elevated roles are provisioned internally.
const SIGNUP_NODES = NIGERIAN_STATES.filter((state) => state !== "Global");

export const signup = async (req, res) => {
  const { email, password, name, phone, assignedState } = req.body;

  try {
    if (typeof email !== "string" || typeof password !== "string" || typeof name !== "string" || !email.trim() || !password || !name.trim()) {
      return res.status(400).json({ success: false, message: "Name, email, and password are required" });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    }
    if (assignedState && (typeof assignedState !== "string" || !SIGNUP_NODES.includes(assignedState))) {
      return res.status(400).json({ success: false, message: "Please choose a valid market" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ success: false, message: "An account with this email already exists" });
    }

    const hashedPassword      = await bcryptjs.hash(password, 10);
    const verification        = newVerificationFields(crypto.randomInt, Date.now()); // 6-digit code + expiry

    const user = new User({
      email:                        normalizedEmail,
      password:                     hashedPassword,
      name,
      phone:                        phone || "",
      role:                         "buyer",
      assignedState:                assignedState || SIGNUP_NODES[0],
      ...verification,
    });

    await user.save();

    // The account exists now, so an email outage must not make registration look like it failed.
    const emailSent = await deliverVerificationCode(user.email, verification.verificationToken);
    if (!emailSent) {
      // Let the user request a new code immediately (see emailVerification.controller.js).
      await User.updateOne({ _id: user._id }, { verificationTokenExpiresAt: retryableExpiry(Date.now()) });
    }

    res.status(201).json({
      success: true,
      emailSent,
      message: emailSent
        ? "Account created successfully. Please check your email for your verification code."
        : "Account created, but we could not send your verification code. Use Resend code.",
      user: {
        _id:           user._id,
        name:          user.name,
        email:         user.email,
        role:          user.role,
        assignedState: user.assignedState,
        isVerified:    user.isVerified,
        kycStatus:     user.kycStatus,
      },
    });
  } catch (error) {
    console.error("[signup]", error);
    // Two signups for one email at the same moment: treat the loser like any duplicate.
    if (error?.code === 11000) {
      return res.status(400).json({ success: false, message: "An account with this email already exists" });
    }
    // Never return internal error text to the client.
    res.status(500).json({ success: false, message: "We could not create your account. Please try again." });
  }
};

// ── VERIFY EMAIL ──────────────────────────────────────────────────────────────
export const verifyEmail = async (req, res) => {
  const { code, email } = req.body;

  try {
    if (!code || !email) {
      return res.status(400).json({ success: false, message: "Email and verification code are required" });
    }

    // The code is bound to the email it was sent to, so a code cannot be guessed against "anyone".
    const user = await User.findOne({
      email:                      String(email).toLowerCase(),
      verificationToken:          String(code),
      verificationTokenExpiresAt: { $gt: Date.now() },
    }).select("+verificationToken");

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired verification code" });
    }

    user.isVerified                    = true;
    user.verificationToken             = undefined;
    user.verificationTokenExpiresAt    = undefined;
    await user.save();

    // Best effort: the account is verified already, so a mail outage must not make this request fail.
    await deliverWelcomeEmail(user.email, user.name);

    res.status(200).json({
      success: true,
      message: "Email verified successfully! Welcome to Gimbiya Mall.",
      user: {
        _id:           user._id,
        name:          user.name,
        email:         user.email,
        role:          user.role,
        assignedState: user.assignedState,
        isVerified:    user.isVerified,
        kycStatus:     user.kycStatus,
      },
    });
  } catch (error) {
    console.error("[verifyEmail]", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// ── LOGIN ─────────────────────────────────────────────────────────────────────
export const login = async (req, res) => {
  const { email, password } = req.body;

  try {
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return res.status(400).json({ success: false, message: "Email and password are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }

    if (!user.isActive) {
      return res.status(403).json({ success: false, message: "Account has been suspended. Contact support." });
    }

    const isPasswordValid = await bcryptjs.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ success: false, message: "Invalid credentials" });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_VERIFICATION_REQUIRED",
        message: "Please verify your email before logging in.",
        email: user.email,
      });
    }

    generateTokenAndSetCookie(res, user._id);
    user.lastLogin = new Date();
    await user.save();

    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      user: {
        _id:           user._id,
        name:          user.name,
        email:         user.email,
        role:          user.role,
        assignedState: user.assignedState,
        isVerified:    user.isVerified,
        kycStatus:     user.kycStatus,
        lastLogin:     user.lastLogin,
      },
    });
  } catch (error) {
    console.error("[login]", error);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
};

// ── LOGOUT ────────────────────────────────────────────────────────────────────
export const logout = async (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  });
  res.status(200).json({ success: true, message: "Logged out successfully" });
};

// ── FORGOT PASSWORD ───────────────────────────────────────────────────────────
export const forgotPassword = async (req, res) => {
  const { email } = req.body;

  try {
    if (!email) {
      return res.status(400).json({ success: false, message: "Email is required" });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      // Don't reveal whether email exists — security best practice
      return res.status(200).json({ success: true, message: "If that email exists, a reset link has been sent." });
    }

    const resetToken          = crypto.randomBytes(20).toString("hex");
    const resetTokenExpiresAt = Date.now() + 1 * 60 * 60 * 1000; // 1 hour

    user.resetPasswordToken       = resetToken;
    user.resetPasswordExpiresAt   = resetTokenExpiresAt;
    await user.save();

    await sendPasswordResetEmail(
      user.email,
      `${process.env.CLIENT_URL}/reset-password/${resetToken}`
    );

    res.status(200).json({ success: true, message: "If that email exists, a reset link has been sent." });
  } catch (error) {
    console.error("[forgotPassword]", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ── RESET PASSWORD ────────────────────────────────────────────────────────────
export const resetPassword = async (req, res) => {
  const { token }    = req.params;
  const { password } = req.body;

  try {
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    }

    const user = await User.findOne({
      resetPasswordToken:       token,
      resetPasswordExpiresAt:   { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired reset token" });
    }

    user.password               = await bcryptjs.hash(password, 10);
    user.resetPasswordToken     = undefined;
    user.resetPasswordExpiresAt = undefined;
    await user.save();

    await sendResetSuccessEmail(user.email);

    res.status(200).json({ success: true, message: "Password reset successful. You can now log in." });
  } catch (error) {
    console.error("[resetPassword]", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// ── CHECK AUTH ────────────────────────────────────────────────────────────────
export const checkAuth = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password");
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    console.error("[checkAuth]", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
