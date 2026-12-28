import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcryptjs from "bcryptjs";
import mongoose from "mongoose";
import { mailtrapClient } from "../mailtrap/mailtrap.config.js";
import { User } from "../models/user.model.js";
import { forgotPassword, resetPassword } from "../controllers/passwordReset.controller.js";
import { verifyToken, optionalVerifyToken } from "../middleware/verifyToken.js";
import { generateTokenAndSetCookie } from "../utils/generateTokenAndSetCookie.js";

const uri = process.env.MONGODB_URI_TEST;
const expectedDatabase = "gimbiya_auth_test";
if (!uri) throw new Error("Set MONGODB_URI_TEST to a local test database URI");

const parsedUri = new URL(uri);
const database = decodeURIComponent(parsedUri.pathname.slice(1));
if (
  !["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol) ||
  !["localhost", "127.0.0.1", "::1"].includes(parsedUri.hostname) ||
  database !== expectedDatabase
) {
  throw new Error(`MONGODB_URI_TEST must point to loopback/${expectedDatabase}`);
}

const originalSend = mailtrapClient.send;
const originalLog = console.log;
const originalError = console.error;
const createdUserIds = [];
const fixturePrefix = `password-reset-${process.pid}-${crypto.randomUUID()}`;
const successReply = {
  success: true,
  message: "If that email exists, a reset link has been sent.",
};
let completed = false;

function makeResponse() {
  return {
    statusCode: null,
    body: null,
    cookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    cookie(...args) {
      this.cookies.push(args);
      return this;
    },
  };
}

async function createUser(label) {
  const user = await User.create({
    email: `${fixturePrefix}-${label}@example.test`,
    password: await bcryptjs.hash("initial-password", 4),
    name: "Reset Test User",
    publicId: `TEST-${crypto.randomUUID()}`,
    isVerified: true,
  });
  createdUserIds.push(user._id);
  return user;
}

function setResetToken(user, token, expiresAt = new Date(Date.now() + 15 * 60 * 1000)) {
  user.resetPasswordToken = crypto.createHash("sha256").update(token).digest("hex");
  user.resetPasswordExpiresAt = expiresAt;
  return user.save();
}

function resetRequest(token, password = "new-password-123") {
  const response = makeResponse();
  return resetPassword({ params: { token }, body: { password } }, response).then(() => response);
}

try {
  console.log = () => {};
  console.error = () => {};
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  mailtrapClient.send = async () => ({ success: true });

  const resetUser = await createUser("single-use");
  const resetToken = crypto.randomBytes(32).toString("hex");
  const sessionBeforeReset = makeResponse();
  generateTokenAndSetCookie(sessionBeforeReset, resetUser);
  await setResetToken(resetUser, resetToken);

  const firstReset = await resetRequest(resetToken);
  const secondReset = await resetRequest(resetToken);
  assert.equal(firstReset.statusCode, 200);
  assert.equal(secondReset.statusCode, 400);

  const resetUserAfter = await User.findById(resetUser._id).select("+resetPasswordToken");
  assert.equal(resetUserAfter.resetPasswordToken, null);
  assert.equal(resetUserAfter.resetPasswordExpiresAt, null);
  assert.equal(resetUserAfter.authVersion, 1);
  assert.equal(await bcryptjs.compare("new-password-123", resetUserAfter.password), true);

  let protectedNextCalled = false;
  const protectedResponse = makeResponse();
  await verifyToken(
    { cookies: { token: sessionBeforeReset.cookies[0][1] }, headers: {} },
    protectedResponse,
    () => { protectedNextCalled = true; }
  );
  assert.equal(protectedResponse.statusCode, 401);
  assert.equal(protectedNextCalled, false);

  let optionalNextCalled = false;
  const optionalRequest = { cookies: { token: sessionBeforeReset.cookies[0][1] }, headers: {} };
  await optionalVerifyToken(optionalRequest, makeResponse(), () => { optionalNextCalled = true; });
  assert.equal(optionalRequest.user, undefined);
  assert.equal(optionalNextCalled, true);

  const concurrentUser = await createUser("concurrent");
  const concurrentToken = crypto.randomBytes(32).toString("hex");
  await setResetToken(concurrentUser, concurrentToken);
  const concurrentResults = await Promise.all([
    resetRequest(concurrentToken),
    resetRequest(concurrentToken),
  ]);
  assert.deepEqual(concurrentResults.map(({ statusCode }) => statusCode).sort(), [200, 400]);
  const concurrentUserAfter = await User.findById(concurrentUser._id);
  assert.equal(concurrentUserAfter.authVersion, 1);

  const expiredUser = await createUser("expired");
  await setResetToken(expiredUser, "expired-token", new Date(Date.now() - 1000));
  const expiredResult = await resetRequest("expired-token");
  assert.equal(expiredResult.statusCode, 400);

  const knownEmailUser = await createUser("forgot");
  const deliveries = [];
  mailtrapClient.send = async (message) => {
    deliveries.push(message);
    return { success: true };
  };
  const forgotResponse = makeResponse();
  await forgotPassword({ body: { email: ` ${knownEmailUser.email.toUpperCase()} ` } }, forgotResponse);
  assert.equal(forgotResponse.statusCode, 200);
  assert.deepEqual(forgotResponse.body, successReply);
  const rawToken = deliveries[0].html.match(/\/reset-password\/([a-f0-9]{64})/)[1];
  const storedForgotUser = await User.findById(knownEmailUser._id).select("+resetPasswordToken");
  assert.equal(
    storedForgotUser.resetPasswordToken,
    crypto.createHash("sha256").update(rawToken).digest("hex")
  );
  assert.notEqual(storedForgotUser.resetPasswordToken, rawToken);
  assert.ok(storedForgotUser.resetPasswordExpiresAt.getTime() <= Date.now() + 15 * 60 * 1000);

  const unknownResponse = makeResponse();
  await forgotPassword({ body: { email: `${fixturePrefix}-unknown@example.test` } }, unknownResponse);
  assert.equal(unknownResponse.statusCode, 200);
  assert.deepEqual(unknownResponse.body, successReply);

  const failedMailUser = await createUser("mail-failure");
  mailtrapClient.send = async () => { throw new Error("mail unavailable"); };
  const failedMailResponse = makeResponse();
  await forgotPassword({ body: { email: failedMailUser.email } }, failedMailResponse);
  assert.equal(failedMailResponse.statusCode, 200);
  assert.deepEqual(failedMailResponse.body, successReply);

  await new Promise((resolve) => setImmediate(resolve));
  completed = true;
} finally {
  mailtrapClient.send = originalSend;
  console.log = originalLog;
  console.error = originalError;
  if (mongoose.connection.readyState !== 0) {
    if (createdUserIds.length) await User.deleteMany({ _id: { $in: createdUserIds } });
    await mongoose.disconnect();
  }
}

if (completed) console.log("password reset MongoDB integration tests passed");
