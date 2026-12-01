const shopTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Sarajevo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function isValidBookingSlot(startsAt: Date, now = new Date()): boolean {
  if (Number.isNaN(startsAt.getTime()) || startsAt <= now) return false;
  if (startsAt.getUTCSeconds() !== 0 || startsAt.getUTCMilliseconds() !== 0) return false;

  const parts = shopTime.formatToParts(startsAt);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);

  return hour >= 10 && (hour < 19 || (hour === 19 && minute === 30)) && minute % 30 === 0;
}
