import assert from "node:assert/strict";
import { test } from "node:test";
import { barberBookingSchema, cancelSchema, cancellationsSeenSchema, createBookingSchema, hoursLabel } from "./bookings.js";

const validBooking = {
  name: "Sam Barber",
  phone: "061 123 456",
  barber: "Harun",
  service: "Haircut",
  startsAt: "2099-01-01T12:00:00Z",
};

test("accepts a valid booking without optional notes", () => {
  assert.equal(createBookingSchema.safeParse(validBooking).success, true);
});

test("rejects incomplete booking details", () => {
  const result = createBookingSchema.safeParse({ ...validBooking, barber: " " });

  assert.equal(result.success, false);
});

test("rejects malformed appointment times and oversized notes", () => {
  assert.equal(createBookingSchema.safeParse({ ...validBooking, startsAt: "tomorrow" }).success, false);
  assert.equal(createBookingSchema.safeParse({ ...validBooking, notes: "x".repeat(1001) }).success, false);
});

test("barber booking for a customer requires a real phone number", () => {
  const { barber: _barber, ...forCustomer } = validBooking;
  assert.equal(barberBookingSchema.safeParse(forCustomer).success, true);
  assert.equal(barberBookingSchema.safeParse({ ...forCustomer, phone: "000000" }).success, false);
});

test("acknowledging cancellations needs a bounded list of ids", () => {
  assert.equal(cancellationsSeenSchema.safeParse({ ids: ["abc"] }).success, true);
  assert.equal(cancellationsSeenSchema.safeParse({ ids: [] }).success, false);
  assert.equal(cancellationsSeenSchema.safeParse({}).success, false);
  assert.equal(cancellationsSeenSchema.safeParse({ ids: Array.from({ length: 51 }, (_, i) => `id${i}`) }).success, false);
});

test("hour counts use Bosnian plural forms", () => {
  assert.deepEqual([1, 2, 4, 5, 11, 12, 21, 24].map(hoursLabel), ["1 sat", "2 sata", "4 sata", "5 sati", "11 sati", "12 sati", "21 sat", "24 sata"]);
});

test("a cancellation reason is optional and bounded", () => {
  assert.equal(cancelSchema.safeParse({}).success, true);
  assert.equal(cancelSchema.safeParse({ reason: "Bolestan sam" }).success, true);
  assert.equal(cancelSchema.safeParse({ reason: "x".repeat(301) }).success, false);
});
