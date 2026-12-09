export const SERVICES = [
  { name: "Šišanje", price: "20 KM" },
  { name: "Šišanje + brada", price: "25 / 30 KM" },
  { name: "Brada", price: "10 KM" },
  { name: "Pranje kose", price: "5 KM" },
  { name: "Vosak", price: "5 / 10 KM" },
  { name: "Urban Classic", price: "50 KM" },
] as const;

/** How many calendar days ahead (shop time) a customer may book. */
export const BOOKING_HORIZON_DAYS = 30;

/** How many upcoming PENDING/CONFIRMED bookings one customer account may hold. */
export const MAX_ACTIVE_BOOKINGS_PER_USER = 3;

/** Customers may cancel an active booking up to this many hours before it starts. */
export const CANCELLATION_CUTOFF_HOURS = 2;

/** Weekdays the whole shop is closed (1 = Monday … 7 = Sunday, shop time): no barber can be booked. */
export const CLOSED_WEEKDAYS: readonly number[] = [7];
