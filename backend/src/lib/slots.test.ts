import assert from "node:assert/strict";
import { test } from "node:test";
import { isCancellable, isValidBookingSlot, isWithinBookingHorizon } from "./slots.js";
import { CANCELLATION_CUTOFF_HOURS } from "./shopConfig.js";

test("accepts a future slot on a 30-minute boundary", () => {
  assert.equal(isValidBookingSlot(new Date("2026-01-15T09:00:00Z"), new Date("2026-01-15T08:00:00Z")), true);
});

test("rejects times before 10:00 and at or after 20:00 in Sarajevo", () => {
  const now = new Date("2026-01-15T08:00:00Z");
  assert.equal(isValidBookingSlot(new Date("2026-01-15T08:30:00Z"), now), false);
  assert.equal(isValidBookingSlot(new Date("2026-01-15T19:00:00Z"), now), false);
  assert.equal(isValidBookingSlot(new Date("2026-01-15T18:30:00Z"), now), true);
});

test("rejects a time off the 30-minute boundary", () => {
  assert.equal(isValidBookingSlot(new Date("2026-01-15T09:15:00Z"), new Date("2026-01-15T08:00:00Z")), false);
});

test("rejects seconds and milliseconds", () => {
  const now = new Date("2026-01-15T08:00:00Z");
  assert.equal(isValidBookingSlot(new Date("2026-01-15T12:00:01+01:00"), now), false);
  assert.equal(isValidBookingSlot(new Date("2026-01-15T12:00:00.500+01:00"), now), false);
});

test("accepts the 19:30 closing slot and rejects 20:00 in winter and summer", () => {
  const now = new Date("2026-01-15T08:00:00Z");
  assert.equal(isValidBookingSlot(new Date("2026-01-15T19:00:00+01:00"), now), true);
  assert.equal(isValidBookingSlot(new Date("2026-01-15T19:30:00+01:00"), now), true);
  assert.equal(isValidBookingSlot(new Date("2026-01-15T20:00:00+01:00"), now), false);
  assert.equal(isValidBookingSlot(new Date("2026-07-15T19:30:00+02:00"), now), true);
  assert.equal(isValidBookingSlot(new Date("2026-07-15T20:00:00+02:00"), now), false);
});

test("rejects a past time", () => {
  assert.equal(isValidBookingSlot(new Date("2026-01-15T09:00:00Z"), new Date("2026-01-15T10:00:00Z")), false);
});

test("validates the instant independently of its ISO offset", () => {
  const winterZ = new Date("2026-01-15T12:00:00Z");
  const winterOffset = new Date("2026-01-15T13:00:00+01:00");
  const summerZ = new Date("2026-07-15T11:00:00Z");
  const summerOffset = new Date("2026-07-15T13:00:00+02:00");
  const now = new Date("2026-01-15T08:00:00Z");

  assert.equal(winterZ.getTime(), winterOffset.getTime());
  assert.equal(isValidBookingSlot(winterZ, now), true);
  assert.equal(isValidBookingSlot(winterOffset, now), true);
  assert.equal(summerZ.getTime(), summerOffset.getTime());
  assert.equal(isValidBookingSlot(summerZ, now), true);
  assert.equal(isValidBookingSlot(summerOffset, now), true);
});

test("accepts bookings up to the last day of the horizon in shop time", () => {
  const now = new Date("2026-01-15T22:30:00Z"); // 23:30 on 15 Jan in Sarajevo
  assert.equal(isWithinBookingHorizon(new Date("2026-02-14T18:30:00Z"), now), true); // 14 Feb, day 30
  assert.equal(isWithinBookingHorizon(new Date("2026-02-15T09:00:00Z"), now), false); // 15 Feb, day 31
});

test("counts horizon days by Sarajevo calendar date, not UTC", () => {
  const now = new Date("2026-01-15T23:30:00Z"); // already 16 Jan in Sarajevo
  assert.equal(isWithinBookingHorizon(new Date("2026-02-15T09:00:00Z"), now), true); // 15 Feb, day 30
});

test("allows cancelling until the cutoff before the appointment", () => {
  const startsAt = new Date("2026-01-15T12:00:00Z");
  const deadline = new Date(startsAt.getTime() - CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000);
  assert.equal(isCancellable(startsAt, new Date(deadline.getTime() - 1)), true);
  assert.equal(isCancellable(startsAt, deadline), true);
  assert.equal(isCancellable(startsAt, new Date(deadline.getTime() + 1)), false);
  assert.equal(isCancellable(startsAt, new Date("2026-01-15T13:00:00Z")), false);
});
