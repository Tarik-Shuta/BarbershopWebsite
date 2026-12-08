import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPhone, isValidPhone } from "./phone.ts";

test("isValidPhone accepts real numbers and rejects spam", () => {
  for (const ok of ["061 123 456", "+387 61 123 456", "+387 60 123 456", "033 123 456", "060 312 3456", "+49 151 23456789"]) assert.equal(isValidPhone(ok), true, ok);
  for (const bad of ["", "123456", "000000000", "12345678", "060 1", "abc"]) assert.equal(isValidPhone(bad), false, bad);
});

test("formatPhone formats stored E.164 numbers and leaves unknown values alone", () => {
  assert.equal(formatPhone("+38761123456"), "+387 61 123 456");
  assert.equal(formatPhone("bad"), "bad");
});
