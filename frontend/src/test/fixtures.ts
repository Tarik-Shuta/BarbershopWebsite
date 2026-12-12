import type { SessionUser } from "../lib/session.ts";

export const customer: SessionUser = {
  id: "user-1",
  name: "Amar Hodžić",
  email: "amar@example.com",
  phone: "+38761123456",
  role: "CUSTOMER",
  barberName: null,
};

export const barber: SessionUser = {
  id: "barber-1",
  name: "Harun",
  email: "harun@urban-barbershop.local",
  phone: "+38760346446",
  role: "BARBER",
  barberName: "Harun",
};

export const services = [
  { name: "Šišanje", price: "15 KM" },
  { name: "Brada", price: "10 KM" },
];

export const bookingRules = { horizonDays: 14, maxActiveBookings: 3, cancellationCutoffHours: 2, closedWeekdays: [7] };
