export const MIN_PASSWORD_LENGTH = 8;

export const isValidPassword = (password) =>
  typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH;

export const passwordLengthMessage = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
