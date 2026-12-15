import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, gt, gte, inArray, isNull, lte, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, classes, notifications, schoolHolidays, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSupportedMeetingUrl } from "@/lib/meeting-links";
import { addCalendarDays, createTimetableEvents, parseTimetableDate } from "@/lib/class-timetable";
import { notifySchoolAudience } from "@/lib/notification-delivery";

const schema = z.object({
  title: z.string().trim().min(1).max(160),
  classId: z.string().uuid(),
  departmentId: z.string().uuid().optional().or(z.literal("")),
  startDate: z.string().refine(parseTimetableDate, "Enter a valid start date."),
  endDate: z.string().refine(parseTimetableDate, "Enter a valid end date."),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid class start time."),
  repeatDays: z.array(z.number().int().min(1).max(5)).min(1).max(5),
  examDate: z.string().refine(parseTimetableDate, "Enter a valid exam date."),
  examTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reportBackTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("09:00"),
  room: z.string().trim().max(160).optional(),
  deliveryMode: z.enum(["online", "physical"]).default("physical"),
  meetUrl: z.string().trim().url().optional().or(z.literal("")),
}).strict().refine((data) => data.endDate >= data.startDate, { message: "The level end date must be on or after its start date.", path: ["endDate"] })
  .refine((data) => data.examDate >= data.startDate && data.examDate <= data.endDate, { message: "Choose an exam date within the level dates.", path: ["examDate"] })
  .refine((data) => new Date(`${data.endDate}T00:00:00Z`).getTime() - new Date(`${data.startDate}T00:00:00Z`).getTime() <= 366 * 86_400_000, { message: "A level timetable can cover up to 12 months.", path: ["endDate"] })
  .refine((data) => new Set(data.repeatDays).size === data.repeatDays.length, { message: "Select each teaching day only once.", path: ["repeatDays"] })
  .refine((data) => !data.meetUrl || (data.deliveryMode === "online" && isSupportedMeetingUrl(data.meetUrl)), { message: "Only online classes can have a supported meeting link.", path: ["meetUrl"] });

function eatDateTime(date: string, time: string) { return new Date(`${date}T${time}:00+03:00`); }

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["super_admin", "head_academics", "teacher", "admin"].includes(user.role)) return NextResponse.json({ error: "Academic scheduling access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (input.startDate < today) return NextResponse.json({ error: "Choose a level start date that is today or later." }, { status: 400 });
  const start = eatDateTime(input.startDate, input.startTime);
  if (start <= new Date()) return NextResponse.json({ error: "Choose a class start time that has not passed." }, { status: 400 });
  const exam = eatDateTime(input.examDate, input.examTime);
  const reportBackDate = addCalendarDays(input.examDate, 7);
  const reportBack = eatDateTime(reportBackDate, input.reportBackTime);
  for (const [label, date] of [["Class", start], ["Exam", exam], ["Report-back", reportBack]] as const) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const minutes = Number(parts.find((part) => part.type === "hour")?.value) * 60 + Number(parts.find((part) => part.type === "minute")?.value);
    if (minutes < 8 * 60 || minutes > 18 * 60) return NextResponse.json({ error: `${label} must start between 8:00 a.m. and 6:00 p.m. East Africa Time so its two-hour slot ends by 8:00 p.m.` }, { status: 400 });
  }
  const [schoolClass] = await db.select({ id: classes.id, teacherId: classes.teacherId, departmentId: classes.departmentId })
    .from(classes).where(and(eq(classes.id, input.classId), isNull(classes.deletedAt))).limit(1);
  if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });
  if (input.departmentId && schoolClass.departmentId !== input.departmentId) return NextResponse.json({ error: "Choose a class within the selected department." }, { status: 400 });
  if (!schoolClass.teacherId) return NextResponse.json({ error: "Assign an active teacher to this class before scheduling it." }, { status: 409 });
  if (user.role === "teacher" && schoolClass.teacherId !== user.id) return NextResponse.json({ error: "You can only schedule your own assigned classes." }, { status: 403 });
  const [teacher] = await db.select({ id: users.id, role: users.role, status: users.status, deletedAt: users.deletedAt }).from(users).where(eq(users.id, schoolClass.teacherId)).limit(1);
  if (!teacher || teacher.role !== "teacher" || !["active", "registered"].includes(teacher.status) || teacher.deletedAt) return NextResponse.json({ error: "This class does not have an active assigned teacher." }, { status: 409 });
  const status = user.role === "teacher" ? "pending" as const : "published" as const;
  const scheduleGroupId = crypto.randomUUID();
  const holidayQueryEnd = reportBackDate > input.endDate ? reportBackDate : input.endDate;
  const holidays = await db.select({ startsOn: schoolHolidays.startsOn, endsOn: schoolHolidays.endsOn }).from(schoolHolidays)
    .where(and(eq(schoolHolidays.status, "approved"), lte(schoolHolidays.startsOn, holidayQueryEnd), or(isNull(schoolHolidays.endsOn), gte(schoolHolidays.endsOn, input.startDate))));
  const holidayDates = new Set<string>();
  for (const holiday of holidays) {
    const first = holiday.startsOn > input.startDate ? holiday.startsOn : input.startDate;
    const end = holiday.endsOn ?? holiday.startsOn;
    const last = end < input.endDate ? end : input.endDate;
    for (let day = first; day <= last; day = new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)) holidayDates.add(day);
  }
  const milestoneOnHoliday = (date: string) => holidays.some((holiday) => holiday.startsOn <= date && (holiday.endsOn ?? holiday.startsOn) >= date);
  if (milestoneOnHoliday(input.examDate) || milestoneOnHoliday(reportBackDate)) return NextResponse.json({ error: "The exam or next-level report-back date falls during an approved holiday. Choose a school day." }, { status: 400 });
  let events;
  try {
    events = createTimetableEvents({ ...input, teacherId: teacher.id, room: input.room || null, meetUrl: input.deliveryMode === "online" ? input.meetUrl || null : null, scheduleGroupId }, holidayDates, status, status === "published" ? user.id : null);
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create this timetable." }, { status: 400 }); }
  const first = events[0].startsAt;
  const last = events[events.length - 1].endsAt;
  const conflicts = await db.select({
    startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt,
    classId: timetableSessions.classId, teacherId: timetableSessions.teacherId,
    className: classes.name, teacherName: users.displayName,
  }).from(timetableSessions)
    .leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .leftJoin(users, eq(timetableSessions.teacherId, users.id))
    .where(and(
    or(eq(timetableSessions.teacherId, teacher.id), eq(timetableSessions.classId, schoolClass.id)),
    lt(timetableSessions.startsAt, last), gt(timetableSessions.endsAt, first),
    or(eq(timetableSessions.publicationStatus, "published"), eq(timetableSessions.publicationStatus, "pending")),
  ));
  const collision = events.flatMap((event) => conflicts
    .filter((existing) => event.startsAt < existing.endsAt && event.endsAt > existing.startsAt)
    .map((existing) => ({ event, existing })))[0];
  if (collision) {
    const when = new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(collision.event.startsAt);
    const teacherName = collision.existing.teacherName || "The assigned teacher";
    const otherClass = collision.existing.className || "another class";
    const error = collision.existing.teacherId === teacher.id && collision.existing.classId !== schoolClass.id
      ? `${teacherName} already has ${otherClass} scheduled at that time (${when} EAT). Choose a different slot or teacher.`
      : `${otherClass} already has a timetable entry at that time (${when} EAT). Choose a different slot.`;
    return NextResponse.json({ error, conflict: { teacherName, className: otherClass, startsAt: collision.event.startsAt.toISOString() } }, { status: 409 });
  }
  const inserted = await db.insert(timetableSessions).values(events).returning({ id: timetableSessions.id, scheduleType: timetableSessions.scheduleType, startsAt: timetableSessions.startsAt });
  await db.insert(auditLogs).values({ actorId: user.id, action: user.role === "teacher" ? "submit_level_timetable_for_approval" : "publish_level_timetable", entityType: "timetable_series", entityId: scheduleGroupId, after: { classId: schoolClass.id, teacherId: teacher.id, startDate: input.startDate, endDate: input.endDate, repeatDays: input.repeatDays, events: inserted.length, holidayDatesSkipped: holidayDates.size } });
  if (status === "pending") {
    const reviewers = await db.select({ id: users.id }).from(users).where(and(inArray(users.role, ["admin", "super_admin", "head_academics"]), inArray(users.status, ["active", "registered"]), isNull(users.deletedAt)));
    if (reviewers.length) await db.insert(notifications).values(reviewers.map((reviewer) => ({ userId: reviewer.id, title: `Timetable review needed: ${input.title}`, body: `${user.displayName || "A teacher"} proposed a ${input.startDate} to ${input.endDate} level timetable for their assigned class. Review or adjust it in Timetable approvals before it is shown to students.` })));
  }
  let notifiedCount = 0;
  if (status === "published") try {
    notifiedCount = await notifySchoolAudience({ title: `Class timetable: ${input.title}`, body: `${input.title} runs for ${input.startDate} through ${input.endDate}, ${input.repeatDays.length === 5 ? "Monday to Friday" : "on the selected weekdays"}, for two hours each day. Exam: ${input.examDate} at ${input.examTime}. Report back for the next level: 7 days after the exam at ${input.reportBackTime}. Approved holidays are excluded from teaching days.`, audience: "class", classId: schoolClass.id, excludeUserId: user.id });
  } catch (error) { console.error("Timetable was published, but class notifications failed", error); }
  return NextResponse.json({ ok: true, scheduleGroupId, publicationStatus: status, message: status === "pending" ? "Level timetable submitted. Admin or Head of Academics must approve or adjust it before the class can see it." : "Level timetable published to the assigned class and teacher. Approved holidays are excluded; the public website timetable is separate.", createdCount: inserted.length, holidayDatesSkipped: holidayDates.size, notifiedCount }, { status: 201 });
}
