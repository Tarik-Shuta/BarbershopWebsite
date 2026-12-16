import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Request, Response } from "express";
import { limitDemoLogins, limitLoginAttempts } from "./loginRateLimit.js";

/** Runs one request through a limiter and finishes it with `status`; returns the status the client sees. */
function attempt(limiter: typeof limitLoginAttempts, ip: string, status: number) {
  const response = Object.assign(new EventEmitter(), {
    statusCode: 200,
    setHeader() {},
    status(code: number) { this.statusCode = code; return this; },
    json() { return this; },
  });
  limiter({ ip, body: {} } as Request, response as unknown as Response, () => { response.statusCode = status; });
  response.emit("finish");
  return response.statusCode;
}

test("a successful login clears the failed attempts of that address", () => {
  for (let index = 0; index < 9; index++) assert.equal(attempt(limitLoginAttempts, "10.0.0.1", 401), 401);
  assert.equal(attempt(limitLoginAttempts, "10.0.0.1", 200), 200);
  assert.equal(attempt(limitLoginAttempts, "10.0.0.1", 401), 401);
});

test("a demo login does not reset the password login limit", () => {
  for (let index = 0; index < 10; index++) assert.equal(attempt(limitLoginAttempts, "10.0.0.2", 401), 401);
  assert.equal(attempt(limitDemoLogins, "10.0.0.2", 200), 200);
  assert.equal(attempt(limitLoginAttempts, "10.0.0.2", 401), 429);
});

test("demo logins have their own limit", () => {
  for (let index = 0; index < 60; index++) assert.equal(attempt(limitDemoLogins, "10.0.0.3", 200), 200);
  assert.equal(attempt(limitDemoLogins, "10.0.0.3", 200), 429);
});
