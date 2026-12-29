import assert from "node:assert/strict";
import crypto from "node:crypto";
import bcryptjs from "bcryptjs";
import { User } from "../models/user.model.js";
import { mailtrapClient } from "../mailtrap/mailtrap.config.js";
import { forgotPassword, resetPassword } from "../controllers/passwordReset.controller.js";
import { verifyToken, optionalVerifyToken } from "../middleware/verifyToken.js";
import { generateTokenAndSetCookie } from "../utils/generateTokenAndSetCookie.js";

const originalFindOne = User.findOne;
const originalFindOneAndUpdate = User.findOneAndUpdate;
const originalFindById = User.findById;
const originalSave = User.prototype.save;
const originalSend = mailtrapClient.send;
const originalLog = console.log;
const originalError = console.error;

const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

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

function resetRequest(token, password = "new-password-123") {
  const response = makeResponse();
  return resetPassword({ params: { token }, body: { password } }, response).then(() => response);
}

const forgotReply = {
  success: true,
  message: "If that email exists, a reset link has been sent.",
};

try {
  console.log = () => {};
  console.error = () => {};
  User.prototype.save = async function () { return this; };

  {
    let lookupCalled = false;
    User.findOne = async () => {
      lookupCalled = true;
      return null;
    };
    const response = makeResponse();

    await forgotPassword({ body: { email: "   " } }, response);

    assert.equal(response.statusCode, 400);
    assert.equal(lookupCalled, false);
  }

  {
    let lookup;
    User.findOne = async (filter) => {
      lookup = filter;
      return null;
    };
    const response = makeResponse();

    await forgotPassword({ body: { email: " Missing@Example.com " } }, response);

    assert.deepEqual(lookup, { email: "missing@example.com" });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, forgotReply);
  }

  {
    const user = { email: "person@example.com", save: async function () { return this; } };
    let delivery;
    User.findOne = async () => user;
    mailtrapClient.send = async (message) => {
      delivery = message;
      return { success: true };
    };
    const response = makeResponse();

    await forgotPassword({ body: { email: " Person@Example.com " } }, response);

    const rawToken = delivery.html.match(/\/reset-password\/([a-f0-9]{64})/)[1];
    assert.equal(user.resetPasswordToken, sha256(rawToken));
    assert.notEqual(user.resetPasswordToken, rawToken);
    assert.ok(user.resetPasswordExpiresAt.getTime() > Date.now());
    assert.ok(user.resetPasswordExpiresAt.getTime() <= Date.now() + 15 * 60 * 1000);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, forgotReply);
  }

  {
    User.findOne = async () => null;
    const response = makeResponse();
    await forgotPassword({ body: { email: "not-an-email" } }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, forgotReply);
  }

  {
    const user = { email: "person@example.com", save: async function () { return this; } };
    User.findOne = async () => user;
    mailtrapClient.send = async () => { throw new Error("mail unavailable"); };
    const response = makeResponse();

    await forgotPassword({ body: { email: user.email } }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, forgotReply);
  }

  {
    const user = { email: "person@example.com", save: async function () { return this; } };
    let releaseDelivery;
    User.findOne = async () => user;
    mailtrapClient.send = () => new Promise((resolve) => { releaseDelivery = resolve; });
    const response = makeResponse();
    const request = forgotPassword({ body: { email: user.email } }, response);
    const completedWithoutWaiting = await Promise.race([
      request.then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), 100)),
    ]);

    releaseDelivery();
    await request;
    assert.equal(completedWithoutWaiting, true);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, forgotReply);
  }

  {
    let updateCalled = false;
    User.findOneAndUpdate = async () => {
      updateCalled = true;
      return null;
    };
    const response = await resetRequest("valid-reset-token", "short77");
    assert.equal(response.statusCode, 400);
    assert.equal(updateCalled, false);
  }

  {
    const token = "single-use-reset-token";
    let storedTokenHash = sha256(token);
    const storedExpiry = new Date(Date.now() + 15 * 60 * 1000);
    let authVersion = 0;
    let storedPassword;
    const updates = [];
    User.findOneAndUpdate = async (filter, update, options) => {
      updates.push({ filter, update, options });
      const tokenMatches = filter.resetPasswordToken === storedTokenHash;
      const expiryIsFuture = storedExpiry > filter.resetPasswordExpiresAt.$gt;
      if (!tokenMatches || !expiryIsFuture) {
        return null;
      }

      storedTokenHash = null;
      storedPassword = update.$set.password;
      authVersion += update.$inc.authVersion;
      return { email: "person@example.com", authVersion };
    };
    mailtrapClient.send = async () => { throw new Error("mail unavailable"); };

    const first = await resetRequest(token);
    const second = await resetRequest(token);

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 400);
    assert.equal(updates.length, 2);
    assert.equal(updates[0].filter.resetPasswordToken, sha256(token));
    assert.ok(updates[0].filter.resetPasswordExpiresAt.$gt instanceof Date);
    assert.equal(updates[0].update.$set.resetPasswordToken, null);
    assert.equal(updates[0].update.$set.resetPasswordExpiresAt, null);
    assert.equal(updates[0].update.$inc.authVersion, 1);
    assert.equal(updates[0].options.new, true);
    assert.equal(updates[0].options.runValidators, true);
    assert.equal(await bcryptjs.compare("new-password-123", storedPassword), true);
    assert.equal(authVersion, 1);
  }

  {
    const token = "simultaneous-reset-token";
    let storedTokenHash = sha256(token);
    const storedExpiry = new Date(Date.now() + 15 * 60 * 1000);
    let authVersion = 0;
    User.findOneAndUpdate = async (filter, update) => {
      if (
        filter.resetPasswordToken !== storedTokenHash ||
        storedExpiry <= filter.resetPasswordExpiresAt.$gt
      ) {
        return null;
      }
      storedTokenHash = null;
      authVersion += update.$inc.authVersion;
      return { email: "person@example.com", authVersion };
    };

    const responses = await Promise.all([resetRequest(token), resetRequest(token)]);

    assert.deepEqual(responses.map((response) => response.statusCode).sort(), [200, 400]);
    assert.equal(authVersion, 1);
  }

  {
    let filter;
    User.findOneAndUpdate = async (query) => {
      filter = query;
      return null;
    };
    const response = await resetRequest("expired-reset-token");

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, { success: false, message: "Invalid or expired reset token" });
    assert.ok(filter.resetPasswordExpiresAt.$gt instanceof Date);
  }

  {
    const oldSessionResponse = makeResponse();
    generateTokenAndSetCookie(oldSessionResponse, {
      _id: "000000000000000000000001",
      authVersion: 0,
    });
    const oldSessionToken = oldSessionResponse.cookies[0][1];
    User.findById = () => ({
      select: async () => ({
        _id: "000000000000000000000001",
        authVersion: 1,
        isActive: true,
        isVerified: true,
      }),
    });
    const response = makeResponse();
    let nextCalled = false;

    await verifyToken({ cookies: { token: oldSessionToken }, headers: {} }, response, () => {
      nextCalled = true;
    });

    assert.equal(response.statusCode, 401);
    assert.equal(nextCalled, false);

    const optionalReq = { cookies: { token: oldSessionToken }, headers: {} };
    await optionalVerifyToken(optionalReq, makeResponse(), () => { nextCalled = true; });
    assert.equal(optionalReq.user, undefined);
    assert.equal(nextCalled, true);
  }

  {
    const unverifiedSessionResponse = makeResponse();
    generateTokenAndSetCookie(unverifiedSessionResponse, {
      _id: "000000000000000000000002",
      authVersion: 0,
    });
    User.findById = () => ({
      select: async () => ({
        _id: "000000000000000000000002",
        authVersion: 0,
        isActive: true,
        isVerified: false,
      }),
    });

    const response = makeResponse();
    let nextCalled = false;
    await verifyToken(
      { cookies: { token: unverifiedSessionResponse.cookies[0][1] }, headers: {} },
      response,
      () => { nextCalled = true; }
    );
    assert.equal(response.statusCode, 403);
    assert.equal(response.body.code, "EMAIL_VERIFICATION_REQUIRED");
    assert.equal(nextCalled, false);

    const optionalReq = { cookies: { token: unverifiedSessionResponse.cookies[0][1] }, headers: {} };
    await optionalVerifyToken(optionalReq, makeResponse(), () => { nextCalled = true; });
    assert.equal(optionalReq.user, undefined);
    assert.equal(nextCalled, true);
  }
} finally {
  User.findOne = originalFindOne;
  User.findOneAndUpdate = originalFindOneAndUpdate;
  User.findById = originalFindById;
  User.prototype.save = originalSave;
  mailtrapClient.send = originalSend;
  console.log = originalLog;
  console.error = originalError;
}

console.log("password reset tests passed (mocked; no test database)");
