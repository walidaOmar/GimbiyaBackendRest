/**
 * Chooses between live sending and the Mailtrap test inbox.
 *
 * Why this exists: the installed Mailtrap SDK (3.x) ignores a `sandbox` option on `send()`.
 * In that version the test inbox is reached through `client.testing.send()`, so we pick the right
 * method here, in one place, and every email function keeps calling `mailtrapClient.send(...)` unchanged.
 */

/**
 * @param {{ client: { send: Function, testing: { send: Function } }, sandbox: boolean }} options
 *        client  - a MailtrapClient (or a fake with the same two methods in tests)
 *        sandbox - true: capture in the test inbox, nothing is delivered. false: send for real.
 * @returns {{ send: (mail: object) => Promise<unknown> }}
 */
export function createMailer({ client, sandbox }) {
  return {
    send: (mail) => (sandbox ? client.testing.send(mail) : client.send(mail)),
  };
}
