import assert from "node:assert/strict";
import express from "express";
import authRoutes from "../routes/auth.route.js";

const app = express();
app.use(express.json());
app.use("/auth", authRoutes);

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

try {
  const { port } = server.address();
  const request = (path) => fetch(`http://127.0.0.1:${port}/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });

  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal((await request("login")).status, 400);
  }
  assert.equal((await request("login")).status, 429);
  assert.equal((await request("signup")).status, 400);
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

console.log("auth rate limiter isolation tests passed");
