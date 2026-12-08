import { parsePhoneNumberFromString } from "libphonenumber-js/min";

// Mirrors backend/src/lib/phone.ts: numbers without a country code are read as Bosnian.
// The backend is the real check; this only gives instant feedback in forms.
const DEFAULT_PHONE_COUNTRY = "BA";
export const INVALID_PHONE_MESSAGE = "Unesite ispravan broj telefona (npr. 061 123 456)";

/** All one digit (00000000) or a straight run (12345678, 87654321): typed to get past the form. */
function looksFake(digits: string) {
  if (/^(\d)\1*$/.test(digits)) return true;
  const steps = new Set([...digits].slice(1).map((digit, i) => (Number(digit) - Number(digits[i]) + 10) % 10));
  return steps.size === 1 && (steps.has(1) || steps.has(9));
}

export function isValidPhone(input: string) {
  const phone = parsePhoneNumberFromString(input.trim(), DEFAULT_PHONE_COUNTRY);
  return !!phone?.isPossible() && !looksFake(phone.nationalNumber);
}

/** Readable form for display (+387 61 123 456); older, unnormalized values are shown as stored. */
export function formatPhone(phone: string) {
  const parsed = parsePhoneNumberFromString(phone, DEFAULT_PHONE_COUNTRY);
  return parsed?.isPossible() ? parsed.formatInternational() : phone;
}
