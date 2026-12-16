import assert from "node:assert/strict";
import { test } from "node:test";
import { demoLoginSchema, registerSchema } from "./auth.js";

const valid = { name: "Sam Barber", phone: "061 123 456", email: "sam@example.com" };

test("registration password length is between 6 and 128 characters", () => {
  assert.equal(registerSchema.safeParse({ ...valid, password: "12345" }).success, false);
  assert.equal(registerSchema.safeParse({ ...valid, password: "123456" }).success, true);
  assert.equal(registerSchema.safeParse({ ...valid, password: "x".repeat(128) }).success, true);
  assert.equal(registerSchema.safeParse({ ...valid, password: "x".repeat(129) }).success, false);
});

test("registration rejects an invalid email", () => {
  assert.equal(registerSchema.safeParse({ ...valid, email: "not-an-email", password: "123456" }).success, false);
});

test("an email is trimmed and lowercased before it is checked", () => {
  assert.equal(registerSchema.safeParse({ ...valid, email: " Sam@Example.com ", password: "123456" }).data?.email, "sam@example.com");
});

test("registration rejects a fake phone number and stores a normalized one", () => {
  assert.equal(registerSchema.safeParse({ ...valid, phone: "123456", password: "123456" }).success, false);
  assert.equal(registerSchema.safeParse({ ...valid, phone: "+387 61 123 456", password: "123456" }).data?.phone, "+38761123456");
});

test("demo login accepts only the customer and barber roles", () => {
  assert.equal(demoLoginSchema.safeParse({ role: "customer" }).success, true);
  assert.equal(demoLoginSchema.safeParse({ role: "barber" }).success, true);
  assert.equal(demoLoginSchema.safeParse({ role: "BARBER" }).success, false);
  assert.equal(demoLoginSchema.safeParse({}).success, false);
});
