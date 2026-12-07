function datePart(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function withLocalOffset(date: string, time: string) {
  const local = new Date(`${date}T${time}:00`);
  const offset = -local.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  return `${date}T${time}:00${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

export const today = () => datePart(new Date());

export const dateInput = (date: Date) => datePart(date);

export const localDateTime = withLocalOffset;

export const localMidnight = (date: string) => withLocalOffset(date, "00:00");

export function nextDate(date: string) {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + 1);
  return datePart(next);
}

export function dateRange(value: string) {
  const next = nextDate(value);
  return { from: localMidnight(value), to: localMidnight(next) };
}
