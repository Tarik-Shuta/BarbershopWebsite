-- Customers' own bookings: GET /bookings/mine and the active-booking count.
CREATE INDEX "Booking_userId_idx" ON "Booking"("userId");
