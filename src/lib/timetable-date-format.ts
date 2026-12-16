const TIME_ZONE = "Africa/Kampala";

function toKampalaDate(value: Date | string) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00+03:00`);
  }
  return value instanceof Date ? value : new Date(value);
}

export function formatTimetableDate(value: Date | string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(toKampalaDate(value));
}

export function formatTimetableDateTime(value: Date | string) {
  const date = toKampalaDate(value);
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: TIME_ZONE,
  }).format(date);
  return `${formatTimetableDate(date)} at ${time}`;
}
