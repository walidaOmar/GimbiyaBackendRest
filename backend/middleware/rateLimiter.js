import rateLimit from "express-rate-limit";

// General API: 120 requests per minute per IP
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max:      120,
  message:  { success: false, message: "Too many requests — please slow down." },
  standardHeaders: true,
  legacyHeaders:   false,
});

const createAuthLimiter = (message) => rateLimit({
  windowMs: 60 * 1000,
  max:      10,
  message:  { success: false, message },
  standardHeaders: true,
  legacyHeaders:   false,
});

export const signupLimiter = createAuthLimiter("Too many signup attempts — please wait before trying again.");
export const loginLimiter = createAuthLimiter("Too many login attempts — please wait before trying again.");
export const verifyEmailLimiter = createAuthLimiter("Too many verification attempts — please wait before trying again.");
export const resendVerificationLimiter = createAuthLimiter("Too many verification requests — please wait before trying again.");
export const forgotPasswordLimiter = createAuthLimiter("Too many password reset requests — please wait before trying again.");
export const resetPasswordLimiter = createAuthLimiter("Too many password reset attempts — please wait before trying again.");
export const authLimiter = createAuthLimiter("Too many auth attempts — please wait before trying again.");

// Checkout: 5 per minute (prevents order flooding)
export const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max:      5,
  message:  { success: false, message: "Too many checkout attempts." },
});
