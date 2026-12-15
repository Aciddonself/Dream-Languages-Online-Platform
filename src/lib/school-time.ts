const SCHOOL_TIME_ZONE = "Africa/Kampala";

function asDate(value: Date | string) {
  return value instanceof Date ? value : new Date(value);
}

export function formatSchoolDateTime(value: Date | string) {
  return new Intl.DateTimeFormat("en-UG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: SCHOOL_TIME_ZONE,
  }).format(asDate(value));
}

export function formatSchoolDate(value: Date | string) {
  return new Intl.DateTimeFormat("en-UG", {
    dateStyle: "medium",
    timeZone: SCHOOL_TIME_ZONE,
  }).format(asDate(value));
}

export function formatSchoolScheduleDateTime(value: Date | string) {
  return new Intl.DateTimeFormat("en-UG", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: SCHOOL_TIME_ZONE,
  }).format(asDate(value));
}

export function formatSchoolTime(value: Date | string) {
  return new Intl.DateTimeFormat("en-UG", {
    timeStyle: "short",
    timeZone: SCHOOL_TIME_ZONE,
  }).format(asDate(value));
}
