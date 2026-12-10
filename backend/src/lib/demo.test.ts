import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_IDLE_MS, DEMO_MAX_AGE_MS, planDemoData, shopDate, shopInstant, shouldResetDemo } from "./demo.js";
import { MAX_ACTIVE_BOOKINGS_PER_USER } from "./shopConfig.js";
import { isShopClosedDay, shopWeekdayMinute } from "./workingHours.js";

const customer = { id: "customer", name: "Demo Klijent", phone: "+38761000111" };
const guests = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: `Guest ${id}`, phone: "+38761234500" }));
// A Saturday afternoon, so the plan has to skip the closed Sunday right away.
const now = new Date("2026-03-28T14:10:00Z");
const plan = planDemoData({ now, barber: "Harun", customer, guests });
const startOf = (booking: { startsAt: string | Date }) => new Date(booking.startsAt);

test("shop wall-clock times convert across daylight saving time", () => {
  assert.equal(shopInstant("2026-01-15", "10:00").toISOString(), "2026-01-15T09:00:00.000Z");
  assert.equal(shopInstant("2026-07-15", "10:00").toISOString(), "2026-07-15T08:00:00.000Z");
  assert.equal(shopInstant("2026-03-29", "10:00").toISOString(), "2026-03-29T08:00:00.000Z");
  assert.equal(shopDate(new Date("2026-03-28T23:30:00Z")), "2026-03-29");
});

test("every demo booking is a real slot on an open day, never in time off", () => {
  assert.ok(plan.bookings.length > 50);
  for (const booking of plan.bookings) {
    const startsAt = startOf(booking);
    const { minute } = shopWeekdayMinute(startsAt);
    assert.equal(minute % 30, 0);
    assert.ok(minute >= 600 && minute <= 1170, `slot inside shop hours: ${startsAt.toISOString()}`);
    assert.equal(isShopClosedDay(startsAt), false);
    assert.ok(plan.timeOff.every((block) => startsAt < new Date(block.startsAt) || startsAt >= new Date(block.endsAt)));
  }
});

test("demo bookings never share a slot and avoid slots already taken", () => {
  const starts = plan.bookings.map((booking) => startOf(booking).getTime());
  assert.equal(new Set(starts).size, starts.length);

  const taken = starts.slice(0, 10);
  const replanned = planDemoData({ now, barber: "Harun", customer, guests, taken });
  assert.ok(replanned.bookings.every((booking) => !taken.includes(startOf(booking).getTime())));
});

test("the demo customer can still book, and the barber has requests and a cancellation to see", () => {
  const active = plan.bookings.filter((booking) => booking.userId === "customer" && ["PENDING", "CONFIRMED"].includes(booking.status!) && startOf(booking) > now);
  assert.ok(active.length > 0 && active.length < MAX_ACTIVE_BOOKINGS_PER_USER);

  const upcoming = plan.bookings.filter((booking) => startOf(booking) > now);
  assert.ok(upcoming.filter((booking) => booking.status === "PENDING").length >= 3);
  assert.ok(upcoming.some((booking) => booking.status === "CANCELLED" && booking.cancelledBy === "CUSTOMER" && booking.cancellationSeenAt == null));
  assert.ok(plan.bookings.some((booking) => booking.status === "CONFIRMED" && startOf(booking) < now));
  assert.ok(plan.bookings.every((booking) => booking.status !== "PENDING" || startOf(booking) > now));
});

test("the plan is reproducible for the same day", () => {
  assert.deepEqual(planDemoData({ now, barber: "Harun", customer, guests }), plan);
});

test("demo data resets for a new visitor, not while someone is still using it", () => {
  const start = 1_000_000_000_000;
  const minute = 60_000;
  // Fresh process (deploy or cold start): build it.
  assert.equal(shouldResetDemo({ now: start, lastResetAt: 0, lastActivityAt: 0 }), true);
  // Someone was active 5 minutes ago: keep their changes.
  assert.equal(shouldResetDemo({ now: start + 30 * minute, lastResetAt: start, lastActivityAt: start + 25 * minute }), false);
  // Nobody used it for the idle period: the next visitor starts fresh.
  assert.equal(shouldResetDemo({ now: start + 50 * minute, lastResetAt: start, lastActivityAt: start + 50 * minute - DEMO_IDLE_MS }), true);
  // Reset a moment ago and no activity since: no second reset.
  assert.equal(shouldResetDemo({ now: start + minute, lastResetAt: start, lastActivityAt: 0 }), false);
  // Busy all along, but the data is old enough that "today" has moved on.
  assert.equal(shouldResetDemo({ now: start + DEMO_MAX_AGE_MS, lastResetAt: start, lastActivityAt: start + DEMO_MAX_AGE_MS - minute }), true);
});
