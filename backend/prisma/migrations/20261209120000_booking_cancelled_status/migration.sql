-- Customers can cancel their own bookings. CANCELLED is not an active status, so
-- the Booking_active_slot_key partial index no longer covers the row and the slot frees up.
ALTER TYPE "BookingStatus" ADD VALUE 'CANCELLED';

-- When the customer cancelled, and when the barber acknowledged it on the dashboard.
ALTER TABLE "Booking" ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "cancellationSeenAt" TIMESTAMP(3);
