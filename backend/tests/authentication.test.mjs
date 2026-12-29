import assert from "node:assert/strict";
import bcryptjs from "bcryptjs";
import { User } from "../models/user.model.js";
import { mailtrapClient } from "../mailtrap/mailtrap.config.js";
import { login, signup } from "../controllers/auth.controller.js";

const originalFindOne = User.findOne;
const originalSave = User.prototype.save;
const originalSend = mailtrapClient.send;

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

try {
  User.prototype.save = async function () { return this; };
  mailtrapClient.send = async () => ({ success: true });

  {
    User.findOne = async () => null;
    const response = makeResponse();

    await signup({
      body: { email: " person@example.com ", password: "pass1234", name: "Person" },
    }, response);

    assert.equal(response.statusCode, 201);
    assert.equal(response.cookies.length, 0);
  }

  {
    let lookupCalled = false;
    User.findOne = async () => {
      lookupCalled = true;
      return null;
    };
    const response = makeResponse();

    await signup({
      body: { email: "person@example.com", password: "pass123", name: "Person" },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, {
      success: false,
      message: "Password must be at least 8 characters",
    });
    assert.equal(lookupCalled, false);
  }

  const passwordHash = await bcryptjs.hash("correct-password", 4);
  const makeUser = (isVerified) => ({
    _id: "000000000000000000000001",
    email: "person@example.com",
    password: passwordHash,
    name: "Person",
    role: "buyer",
    assignedState: "Ado bayero mall",
    isVerified,
    isActive: true,
    kycStatus: "PENDING",
    save: async function () { return this; },
  });

  {
    const user = makeUser(false);
    let lookup;
    User.findOne = async (filter) => {
      lookup = filter;
      return user;
    };
    const response = makeResponse();

    await login({
      body: { email: " PERSON@example.com ", password: "correct-password" },
    }, response);

    assert.deepEqual(lookup, { email: "person@example.com" });
    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.body, {
      success: false,
      code: "EMAIL_VERIFICATION_REQUIRED",
      message: "Please verify your email before logging in.",
      email: user.email,
    });
    assert.equal(response.cookies.length, 0);
  }

  {
    User.findOne = async () => makeUser(false);
    const response = makeResponse();

    await login({
      body: { email: "person@example.com", password: "wrong-password" },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.body, { success: false, message: "Invalid credentials" });
    assert.equal(response.cookies.length, 0);
  }

  {
    User.findOne = async () => makeUser(true);
    const response = makeResponse();

    await login({
      body: { email: "person@example.com", password: "correct-password" },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.cookies.length, 1);
    assert.equal(response.cookies[0][0], "token");
  }
} finally {
  User.findOne = originalFindOne;
  User.prototype.save = originalSave;
  mailtrapClient.send = originalSend;
}

console.log("authentication tests passed");
