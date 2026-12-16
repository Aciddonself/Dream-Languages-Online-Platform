export type ClassTimetableInput = {
  title: string;
  classId: string;
  teacherId: string;
  startDate: string;
  endDate: string;
  startTime: string;
  repeatDays: number[];
  examDate: string;
  examTime: string;
  reportBackTime: string;
  room: string | null;
  deliveryMode: "online" | "physical";
  meetUrl: string | null;
  scheduleGroupId: string;
};

export type TimetableEvent = {
  scheduleGroupId: string;
  scheduleType: "class" | "exam" | "report_back";
  scheduleStartDate: string;
  scheduleEndDate: string;
  repeatDays: number[];
  title: string;
  classId: string;
  teacherId: string;
  startsAt: Date;
  endsAt: Date;
  room: string | null;
  deliveryMode: "online" | "physical";
  meetUrl: string | null;
  recurring: boolean;
  publicationStatus: "pending" | "published";
  approvedBy: string | null;
  approvedAt: Date | null;
};

export function addCalendarDays(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function eatDateTime(date: string, time: string) {
  return new Date(`${date}T${time}:00+03:00`);
}

function datesBetween(startDate: string, endDate: string) {
  const dates: string[] = [];
  for (let current = startDate; current <= endDate; current = addCalendarDays(current, 1)) dates.push(current);
  return dates;
}

export function createTimetableEvents(input: ClassTimetableInput, holidayDates: Set<string>, status: "pending" | "published", actorId: string | null): TimetableEvent[] {
  const dates = datesBetween(input.startDate, input.endDate);
  const examDate = input.examDate;
  const reportDate = addCalendarDays(input.examDate, 7);
  const occurrences: TimetableEvent[] = [];
  for (const day of dates) {
    const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay();
    // The exam and next-level report-back replace the regular lesson on those days.
    if (!input.repeatDays.includes(weekday) || holidayDates.has(day) || day === examDate || day === reportDate) continue;
    const startsAt = eatDateTime(day, input.startTime);
    occurrences.push({
      scheduleGroupId: input.scheduleGroupId,
      scheduleType: "class",
      scheduleStartDate: input.startDate,
      scheduleEndDate: input.endDate,
      repeatDays: input.repeatDays,
      title: input.title,
      classId: input.classId,
      teacherId: input.teacherId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * 60 * 60_000),
      room: input.room,
      deliveryMode: input.deliveryMode,
      meetUrl: input.meetUrl,
      recurring: dates.length > 1,
      publicationStatus: status,
      approvedBy: actorId,
      approvedAt: actorId ? new Date() : null,
    });
  }
  if (!occurrences.length) throw new Error("No class days remain after applying the selected weekdays and approved holidays.");

  const examStartsAt = eatDateTime(input.examDate, input.examTime);
  if (holidayDates.has(input.examDate) || holidayDates.has(reportDate)) throw new Error("The exam or next-level report-back date falls during an approved holiday. Choose a school day.");
  const reportStartsAt = eatDateTime(reportDate, input.reportBackTime);
  for (const [scheduleType, title, startsAt] of [
    ["exam", `${input.title} · Level exam`, examStartsAt],
    ["report_back", `${input.title} · Report back for next level`, reportStartsAt],
  ] as const) {
    occurrences.push({
      scheduleGroupId: input.scheduleGroupId,
      scheduleType,
      scheduleStartDate: input.startDate,
      scheduleEndDate: input.endDate,
      repeatDays: input.repeatDays,
      title,
      classId: input.classId,
      teacherId: input.teacherId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 2 * 60 * 60_000),
      room: input.room,
      deliveryMode: input.deliveryMode,
      meetUrl: input.meetUrl,
      recurring: false,
      publicationStatus: status,
      approvedBy: actorId,
      approvedAt: actorId ? new Date() : null,
    });
  }
  return occurrences.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

export function parseTimetableDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
}
