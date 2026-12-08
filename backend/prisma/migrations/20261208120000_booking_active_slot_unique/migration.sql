-- Database-level guarantee against double booking: at most one active
-- (PENDING or CONFIRMED) booking per barber and start time. The advisory lock in
-- routes/bookings.ts stays the primary mechanism; this index is the backstop.
-- Prisma cannot express partial indexes, so this lives in raw SQL only. Prisma 6.12
-- ignores it when diffing; if a future generated migration drops it, remove that line.
--
-- This fails if the table already has duplicates. Find them with:
--   SELECT barber, "startsAt", count(*) FROM "Booking"
--   WHERE status IN ('PENDING', 'CONFIRMED') GROUP BY 1, 2 HAVING count(*) > 1;
CREATE UNIQUE INDEX "Booking_active_slot_key"
  ON "Booking" ("barber", "startsAt")
  WHERE "status" IN ('PENDING', 'CONFIRMED');
