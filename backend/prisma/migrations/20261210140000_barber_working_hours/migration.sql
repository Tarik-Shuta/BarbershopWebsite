-- A barber's regular weekly hours. No rows means the full shop day, every day.
CREATE TABLE "WorkingHours" (
    "barber" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "opensAt" TEXT NOT NULL,
    "closesAt" TEXT NOT NULL,

    CONSTRAINT "WorkingHours_pkey" PRIMARY KEY ("barber","weekday")
);
