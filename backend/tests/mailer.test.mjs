import assert from "node:assert/strict";
import { createMailer } from "../mailtrap/mailer.js";

const makeClient = () => {
  const calls = [];
  return {
    calls,
    send: async (mail) => { calls.push(["live", mail]); return { success: true }; },
    testing: { send: async (mail) => { calls.push(["sandbox", mail]); return { success: true }; } },
  };
};
const mail = { to: [{ email: "a@b.c" }], subject: "x" };

// Sandbox mode must go to the test inbox and must never touch the live endpoint.
{
  const client = makeClient();
  await createMailer({ client, sandbox: true }).send(mail);
  assert.deepEqual(client.calls.map(([where]) => where), ["sandbox"]);
}
// Live mode must go out through the normal sending endpoint only.
{
  const client = makeClient();
  await createMailer({ client, sandbox: false }).send(mail);
  assert.deepEqual(client.calls.map(([where]) => where), ["live"]);
}
console.log("mailer routing tests passed");
