import bcryptjs from "bcryptjs";
import crypto from "crypto";

import { sendPasswordResetEmail, sendResetSuccessEmail } from "../mailtrap/emails.js";
import { User } from "../models/user.model.js";
import { isValidPassword, passwordLengthMessage } from "../policy/password.v1.js";

const RESET_LINK_TTL_MS = 15 * 60 * 1000;
const FORGOT_PASSWORD_REPLY = {
  success: true,
  message: "If that email exists, a reset link has been sent.",
};

const hashResetToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

export const forgotPassword = async (req, res) => {
  const { email } = req.body;

  try {
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ success: false, message: "Email is required" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (user) {
      const resetToken = crypto.randomBytes(32).toString("hex");
      user.resetPasswordToken = hashResetToken(resetToken);
      user.resetPasswordExpiresAt = new Date(Date.now() + RESET_LINK_TTL_MS);
      await user.save();

      const link = `${process.env.CLIENT_URL}/reset-password/${resetToken}`;
      sendPasswordResetEmail(user.email, link)
        .catch((e) => console.error("[forgotPassword]", e.message));
    }

    res.status(200).json(FORGOT_PASSWORD_REPLY);
  } catch (error) {
    console.error("[forgotPassword]", error.name);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
};

export const resetPassword = async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  try {
    if (!isValidPassword(password)) {
      return res.status(400).json({ success: false, message: passwordLengthMessage });
    }
    if (typeof token !== "string" || !token) {
      return res.status(400).json({ success: false, message: "Invalid or expired reset token" });
    }

    const hashedPassword = await bcryptjs.hash(password, 10);
    const user = await User.findOneAndUpdate(
      {
        resetPasswordToken: hashResetToken(token),
        resetPasswordExpiresAt: { $gt: new Date() },
      },
      {
        $set: {
          password: hashedPassword,
          resetPasswordToken: null,
          resetPasswordExpiresAt: null,
        },
        $inc: { authVersion: 1 },
      },
      { new: true, runValidators: true }
    );

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid or expired reset token" });
    }

    sendResetSuccessEmail(user.email)
      .catch((e) => console.error("[resetPassword]", e.message));

    res.status(200).json({ success: true, message: "Password reset successful. You can now log in." });
  } catch (error) {
    console.error("[resetPassword]", error.name);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
};
