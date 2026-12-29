import express from "express";
import {
  signup,
  verifyEmail,
  login,
  logout,
  checkAuth,
} from "../controllers/auth.controller.js";
import { forgotPassword, resetPassword } from "../controllers/passwordReset.controller.js";
import { resendVerification } from "../controllers/emailVerification.controller.js";
import { verifyToken }  from "../middleware/verifyToken.js";
import {
  signupLimiter,
  loginLimiter,
  verifyEmailLimiter,
  resendVerificationLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
} from "../middleware/rateLimiter.js";

const router = express.Router();

// Public routes
router.post("/signup",        signupLimiter, signup);
router.post("/verify-email",  verifyEmailLimiter, verifyEmail);
router.post("/resend-verification", resendVerificationLimiter, resendVerification);
router.post("/login",         loginLimiter, login);
router.post("/logout",        logout);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password/:token", resetPasswordLimiter, resetPassword);

// Protected — requires valid JWT cookie
router.get("/check-auth", verifyToken, checkAuth);

export default router;
