-- Requests nobody answered before their start time are marked EXPIRED.
ALTER TYPE "BookingStatus" ADD VALUE 'EXPIRED';

-- Barbers can cancel too: who cancelled, and the barber's optional reason for the customer.
ALTER TABLE "Booking" ADD COLUMN "cancelledBy" "UserRole",
ADD COLUMN "cancellationReason" TEXT;
