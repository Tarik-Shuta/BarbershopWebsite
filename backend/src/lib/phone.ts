import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { z } from "zod";

// Numbers typed without a country code are read as Bosnian (e.g. 061 123 456).
export const DEFAULT_PHONE_COUNTRY = "BA";
export const INVALID_PHONE_MESSAGE = "Unesite ispravan broj telefona (npr. 061 123 456)";

// Deliberately lenient: only the length is checked against the country's rules (not which
// prefixes exist), plus a few obvious junk patterns. Real numbers should never be rejected.
/** All one digit (00000000) or a straight run (12345678, 87654321): typed to get past the form. */
function looksFake(digits: string) {
  if (/^(\d)\1*$/.test(digits)) return true;
  const steps = new Set([...digits].slice(1).map((digit, i) => (Number(digit) - Number(digits[i]) + 10) % 10));
  return steps.size === 1 && (steps.has(1) || steps.has(9));
}

/** Returns the number in E.164 form (+38761123456) when it is plausible, otherwise null. */
export function normalizePhone(input: string): string | null {
  const phone = parsePhoneNumberFromString(input, DEFAULT_PHONE_COUNTRY);
  if (!phone?.isPossible() || looksFake(phone.nationalNumber)) return null;
  return phone.number;
}

export const phoneSchema = z.string().trim().max(30).transform((value, context) => {
  const phone = normalizePhone(value);
  if (!phone) {
    context.addIssue({ code: "custom", message: INVALID_PHONE_MESSAGE });
    return z.NEVER;
  }
  return phone;
});

/** The user-facing message for a failed parse: the phone message when the phone is what failed. */
export function validationMessage(issues: readonly { path: readonly PropertyKey[] }[], fallback: string) {
  return issues.some((issue) => issue.path[0] === "phone") ? INVALID_PHONE_MESSAGE : fallback;
}
