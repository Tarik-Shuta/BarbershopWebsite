-- Barber time off: days off, holidays and breaks that customers cannot book.
CREATE TABLE "TimeOff" (
    "id" TEXT NOT NULL,
    "barber" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimeOff_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TimeOff_barber_endsAt_idx" ON "TimeOff"("barber", "endsAt");
