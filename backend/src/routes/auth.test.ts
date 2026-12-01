import assert from "node:assert/strict";
import { test } from "node:test";
import { registerSchema } from "./auth.js";

const valid = { name: "Sam Barber", phone: "+387 60 123 456", email: "sam@example.com" };

test("registration password length is between 6 and 128 characters", () => {
  assert.equal(registerSchema.safeParse({ ...valid, password: "12345" }).success, false);
  assert.equal(registerSchema.safeParse({ ...valid, password: "123456" }).success, true);
  assert.equal(registerSchema.safeParse({ ...valid, password: "x".repeat(128) }).success, true);
  assert.equal(registerSchema.safeParse({ ...valid, password: "x".repeat(129) }).success, false);
});

test("registration rejects an invalid email", () => {
  assert.equal(registerSchema.safeParse({ ...valid, email: "not-an-email", password: "123456" }).success, false);
});
