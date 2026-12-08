import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePhone, phoneSchema, validationMessage, INVALID_PHONE_MESSAGE } from "./phone.js";

test("accepts real Bosnian and foreign numbers and normalizes them to E.164", () => {
  assert.equal(normalizePhone("061 123 456"), "+38761123456");
  assert.equal(normalizePhone("+387 61 123 456"), "+38761123456");
  assert.equal(normalizePhone("00387 61 123 456"), "+38761123456");
  assert.equal(normalizePhone("060 312 3456"), "+387603123456");
  assert.equal(normalizePhone("033 222 333"), "+38733222333");
  assert.equal(normalizePhone("+49 151 23456789"), "+4915123456789");
  // Lenient: unusual but plausible numbers pass.
  assert.equal(normalizePhone("+387 60 123 456"), "+38760123456");
  assert.equal(normalizePhone("033 123 456"), "+38733123456");
  assert.equal(normalizePhone("062 000 000"), "+38762000000");
  assert.equal(normalizePhone("061 111 111"), "+38761111111");
});

test("rejects spam, wrong lengths and non-numbers", () => {
  for (const input of ["", "123456", "000000000", "11111111", "12345678", "87654321", "+387 99 999 999", "060 1", "061 123", "061 123 456 789", "abc", "+999 1234567"]) {
    assert.equal(normalizePhone(input), null, input);
  }
});

test("phoneSchema returns the normalized number or a Bosnian error", () => {
  assert.deepEqual(phoneSchema.safeParse(" 061-123-456 ").data, "+38761123456");
  const result = phoneSchema.safeParse("12345");
  assert.equal(result.success, false);
  assert.equal(result.error?.issues[0]?.message, INVALID_PHONE_MESSAGE);
  assert.equal(phoneSchema.safeParse("1".repeat(31)).success, false);
});

test("validationMessage names the phone only when the phone failed", () => {
  assert.equal(validationMessage([{ path: ["phone"] }], "fallback"), INVALID_PHONE_MESSAGE);
  assert.equal(validationMessage([{ path: ["email"] }], "fallback"), "fallback");
});
