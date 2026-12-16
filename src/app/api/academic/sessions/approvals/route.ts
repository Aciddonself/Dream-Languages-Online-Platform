import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne, notInArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, schoolHolidays, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { addCalendarDays, createTimetableEvents, parseTimetableDate } from "@/lib/class-timetable";
import { notifyOne, notifySchoolAudience } from "@/lib/notification-delivery";
import { formatTimetableDate, formatTimetableDateTime } from "@/lib/timetable-date-format";

const canReview = (role: string) => ["admin", "super_admin", "head_academics"].includes(role);

function conflictMessage(teacherName: string | null, className: string | null, startsAt: Date, sameClass: boolean) {
  const when = formatTimetableDateTime(startsAt);
  if (sameClass) return `${className || "This class"} already has another timetable item at ${when} EAT. Adjust the timetable before approving it.`;
  return `${teacherName || "The assigned teacher"} already has ${className || "another class"} scheduled at ${when} EAT. Choose a different time before approving this timetable.`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canReview(user.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  const pending = await db.select({ id: timetableSessions.id, scheduleGroupId: timetableSessions.scheduleGroupId, scheduleType: timetableSessions.scheduleType, scheduleStartDate: timetableSessions.scheduleStartDate, scheduleEndDate: timetableSessions.scheduleEndDate, repeatDays: timetableSessions.repeatDays, title: timetableSessions.title, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, meetUrl: timetableSessions.meetUrl, room: timetableSessions.room, deliveryMode: timetableSessions.deliveryMode, classId: timetableSessions.classId, className: classes.name, teacherId: timetableSessions.teacherId, teacherName: users.displayName, teacherEmail: users.email })
    .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id))
    .where(eq(timetableSessions.publicationStatus, "pending")).orderBy(asc(timetableSessions.startsAt)).limit(1000);
  const grouped = new Map<string, typeof pending>();
  for (const item of pending) {
    const key = item.scheduleGroupId ?? item.id;
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  const schedules = [...grouped.entries()].map(([scheduleGroupId, entries]) => {
    const first = entries.find((item) => item.scheduleType === "class") ?? entries[0];
    return {
      proposalId: scheduleGroupId,
      scheduleGroupId: first.scheduleGroupId,
      title: first.title,
      classId: first.classId,
      className: first.className,
      teacherId: first.teacherId,
      teacherName: first.teacherName,
      teacherEmail: first.teacherEmail,
      scheduleStartDate: first.scheduleStartDate,
      scheduleEndDate: first.scheduleEndDate,
      repeatDays: first.repeatDays,
      startsAt: first.startsAt,
      endsAt: first.endsAt,
      sessionCount: entries.filter((item) => item.scheduleType === "class").length,
      exam: entries.find((item) => item.scheduleType === "exam") ? { startsAt: entries.find((item) => item.scheduleType === "exam")!.startsAt, endsAt: entries.find((item) => item.scheduleType === "exam")!.endsAt } : null,
      reportBack: entries.find((item) => item.scheduleType === "report_back") ? { startsAt: entries.find((item) => item.scheduleType === "report_back")!.startsAt, endsAt: entries.find((item) => item.scheduleType === "report_back")!.endsAt } : null,
      legacySessionId: first.id,
      room: first.room,
      deliveryMode: first.deliveryMode,
      meetUrl: first.meetUrl,
    };
  });
  return NextResponse.json({ schedules });
}

const decisionSchema = z.object({
  scheduleGroupId: z.string().uuid().optional(),
  sessionId: z.string().uuid().optional(),
  decision: z.enum(["approve", "reject", "adjust_and_approve"]),
  note: z.string().trim().max(500).optional(),
  startDate: z.string().refine(parseTimetableDate).optional(),
  endDate: z.string().refine(parseTimetableDate).optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  repeatDays: z.array(z.number().int().min(1).max(5)).min(1).max(5).optional(),
  examDate: z.string().refine(parseTimetableDate).optional(),
  examTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  reportBackTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  room: z.string().trim().max(160).optional(),
  deliveryMode: z.enum(["online", "physical"]).optional(),
}).strict().refine((value) => Boolean(value.scheduleGroupId || value.sessionId), { message: "A timetable proposal is required." })
  .refine((value) => !value.repeatDays || new Set(value.repeatDays).size === value.repeatDays.length, { message: "Select each teaching day only once." });

export async function PATCH(request: Request) {
  const reviewer = await getCurrentUser();
  if (!reviewer) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canReview(reviewer.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const pendingRows = await db.select().from(timetableSessions).where(and(
    eq(timetableSessions.publicationStatus, "pending"),
    input.scheduleGroupId ? eq(timetableSessions.scheduleGroupId, input.scheduleGroupId) : eq(timetableSessions.id, input.sessionId!),
  ));
  if (!pendingRows.length) return NextResponse.json({ error: "This timetable proposal is no longer pending review." }, { status: 409 });
  const firstClass = pendingRows.find((row) => row.scheduleType === "class") ?? pendingRows[0];
  if (!firstClass.classId || !firstClass.teacherId) return NextResponse.json({ error: "The proposal must be assigned to a class and teacher before approval." }, { status: 409 });
  if (input.decision === "adjust_and_approve") {
    if (!input.scheduleGroupId || !firstClass.scheduleStartDate || !firstClass.scheduleEndDate) return NextResponse.json({ error: "Only complete level timetable proposals can be adjusted here." }, { status: 409 });
    const examRow = pendingRows.find((row) => row.scheduleType === "exam");
    const reportRow = pendingRows.find((row) => row.scheduleType === "report_back");
    const startDate = input.startDate ?? firstClass.scheduleStartDate;
    const endDate = input.endDate ?? firstClass.scheduleEndDate;
    const repeatDays = input.repeatDays ?? firstClass.repeatDays;
    const startTime = input.startTime ?? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(firstClass.startsAt);
    const examDate = input.examDate ?? (examRow?.startsAt.toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" }) ?? endDate);
    const examTime = input.examTime ?? (examRow ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(examRow.startsAt) : "09:00");
    const reportBackTime = input.reportBackTime ?? (reportRow ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(reportRow.startsAt) : "09:00");
    if (endDate < startDate || examDate < startDate || examDate > endDate) return NextResponse.json({ error: "Check the level range and keep the exam date inside it." }, { status: 400 });
    if (new Date(`${endDate}T00:00:00Z`).getTime() - new Date(`${startDate}T00:00:00Z`).getTime() > 366 * 86_400_000) return NextResponse.json({ error: "A level timetable can cover up to 12 months." }, { status: 400 });
    const firstStartsAt = new Date(`${startDate}T${startTime}:00+03:00`);
    if (firstStartsAt <= new Date()) return NextResponse.json({ error: "Choose a future start date and time." }, { status: 400 });
    if ([startTime, examTime, reportBackTime].some((value) => value < "08:00" || value > "18:00")) return NextResponse.json({ error: "Class, exam, and report-back slots must start from 8:00 a.m. to 6:00 p.m. EAT." }, { status: 400 });
    const [schoolClass] = await db.select({ id: classes.id, teacherId: classes.teacherId, deletedAt: classes.deletedAt }).from(classes).where(eq(classes.id, firstClass.classId)).limit(1);
    if (!schoolClass || schoolClass.deletedAt || schoolClass.teacherId !== firstClass.teacherId) return NextResponse.json({ error: "The class assignment changed. Reassign the teacher and resubmit this timetable." }, { status: 409 });
    const reportDate = addCalendarDays(examDate, 7);
    const holidayRows = await db.select({ startsOn: schoolHolidays.startsOn, endsOn: schoolHolidays.endsOn }).from(schoolHolidays)
      .where(and(eq(schoolHolidays.status, "approved"), lte(schoolHolidays.startsOn, reportDate), or(isNull(schoolHolidays.endsOn), gte(schoolHolidays.endsOn, startDate))));
    const holidayDates = new Set<string>();
    for (const holiday of holidayRows) {
      const first = holiday.startsOn > startDate ? holiday.startsOn : startDate;
      const holidayEnd = holiday.endsOn ?? holiday.startsOn;
      const last = holidayEnd < endDate ? holidayEnd : endDate;
      for (let day = first; day <= last; day = new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)) holidayDates.add(day);
    }
    if (holidayRows.some((holiday) => holiday.startsOn <= reportDate && (holiday.endsOn ?? holiday.startsOn) >= reportDate)) return NextResponse.json({ error: "The exam or next-level report-back date falls during an approved holiday." }, { status: 400 });
    let replacement;
    try {
      const deliveryMode = input.deliveryMode ?? firstClass.deliveryMode as "online" | "physical";
      replacement = createTimetableEvents({ scheduleGroupId: input.scheduleGroupId, title: firstClass.title, classId: firstClass.classId, teacherId: firstClass.teacherId, startDate, endDate, startTime, repeatDays, examDate, examTime, reportBackTime, room: input.room ?? firstClass.room, deliveryMode, meetUrl: deliveryMode === "online" ? firstClass.meetUrl : null, }, holidayDates, "published", reviewer.id);
    } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not adjust this timetable." }, { status: 400 }); }
    const minStart = replacement.reduce((value, item) => item.startsAt < value ? item.startsAt : value, replacement[0].startsAt);
    const maxEnd = replacement.reduce((value, item) => item.endsAt > value ? item.endsAt : value, replacement[0].endsAt);
    const conflicts = await db.select({ startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, classId: timetableSessions.classId, teacherId: timetableSessions.teacherId, className: classes.name, teacherName: users.displayName }).from(timetableSessions)
      .leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id)).where(and(
      or(isNull(timetableSessions.scheduleGroupId), ne(timetableSessions.scheduleGroupId, input.scheduleGroupId)), or(eq(timetableSessions.teacherId, firstClass.teacherId), eq(timetableSessions.classId, firstClass.classId)),
      lt(timetableSessions.startsAt, maxEnd), gt(timetableSessions.endsAt, minStart), or(eq(timetableSessions.publicationStatus, "published"), eq(timetableSessions.publicationStatus, "pending")),
    ));
    const collision = replacement.flatMap((event) => conflicts.filter((conflict) => event.startsAt < conflict.endsAt && event.endsAt > conflict.startsAt).map((conflict) => ({ event, conflict })))[0];
    if (collision) return NextResponse.json({ error: conflictMessage(collision.conflict.teacherName, collision.conflict.className, collision.event.startsAt, collision.conflict.classId === firstClass.classId) }, { status: 409 });
    await db.transaction(async (tx) => {
      await tx.delete(timetableSessions).where(eq(timetableSessions.scheduleGroupId, input.scheduleGroupId!));
      await tx.insert(timetableSessions).values(replacement);
      await tx.insert(auditLogs).values({ actorId: reviewer.id, action: "adjust_and_approve_level_timetable", entityType: "timetable_series", entityId: input.scheduleGroupId!, before: { startDate: firstClass.scheduleStartDate, endDate: firstClass.scheduleEndDate, repeatDays: firstClass.repeatDays }, after: { startDate, endDate, repeatDays, examDate, reportBackDate: reportRow?.startsAt.toISOString() ?? null, note: input.note ?? null } });
    });
    try { await notifySchoolAudience({ title: `Timetable approved: ${firstClass.title}`, body: `The timetable was reviewed and adjusted. Classes run ${formatTimetableDate(startDate)} to ${formatTimetableDate(endDate)}; exam ${formatTimetableDate(examDate)} at ${examTime} EAT; report back for the next level seven days after the exam at ${reportBackTime} EAT. View the student timetable for the full schedule.`, audience: "class", classId: firstClass.classId }); }
    catch (error) { console.error("Adjusted timetable was published, but class notifications failed", error); }
    for (const path of ["/student", "/student/timetable", "/teacher", "/teacher/timetable", "/admin", "/admin/timetable", "/hoc", "/hoc/timetable"]) revalidatePath(path);
    return NextResponse.json({ ok: true, status: "published", adjusted: true });
  }

  // Recheck immediately before publishing: another timetable could have been
  // added while this proposal was waiting for review.
  if (input.decision === "approve") {
    const candidateStart = pendingRows.reduce((value, row) => row.startsAt < value ? row.startsAt : value, pendingRows[0].startsAt);
    const candidateEnd = pendingRows.reduce((value, row) => row.endsAt > value ? row.endsAt : value, pendingRows[0].endsAt);
    const existingRows = await db.select({ startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, classId: timetableSessions.classId, teacherId: timetableSessions.teacherId, className: classes.name, teacherName: users.displayName })
      .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id))
      .where(and(
        notInArray(timetableSessions.id, pendingRows.map((row) => row.id)),
        or(eq(timetableSessions.teacherId, firstClass.teacherId), eq(timetableSessions.classId, firstClass.classId)),
        lt(timetableSessions.startsAt, candidateEnd), gt(timetableSessions.endsAt, candidateStart),
        or(eq(timetableSessions.publicationStatus, "published"), eq(timetableSessions.publicationStatus, "pending")),
      ));
    const collision = pendingRows.flatMap((event) => existingRows.filter((existing) => event.startsAt < existing.endsAt && event.endsAt > existing.startsAt).map((existing) => ({ event, existing })))[0];
    if (collision) return NextResponse.json({ error: conflictMessage(collision.existing.teacherName, collision.existing.className, collision.event.startsAt, collision.existing.classId === firstClass.classId) }, { status: 409 });
  }

  const status = input.decision === "approve" ? "published" : "rejected";
  await db.transaction(async (tx) => {
    await tx.update(timetableSessions).set({ publicationStatus: status, approvedBy: reviewer.id, approvedAt: new Date() }).where(inArray(timetableSessions.id, pendingRows.map((row) => row.id)));
    await tx.insert(auditLogs).values({ actorId: reviewer.id, action: input.decision === "approve" ? "approve_class_timetable" : "reject_class_timetable", entityType: input.scheduleGroupId ? "timetable_series" : "timetable_session", entityId: input.scheduleGroupId ?? pendingRows[0].id, after: { status, entries: pendingRows.length, note: input.note ?? null } });
  });
  if (input.decision === "approve") {
    try { await notifySchoolAudience({ title: `Class timetable approved: ${firstClass.title}`, body: `${pendingRows.length} timetable entries are now published for your class. Classes run from ${firstClass.scheduleStartDate ? formatTimetableDate(firstClass.scheduleStartDate) : formatTimetableDate(firstClass.startsAt)} to ${firstClass.scheduleEndDate ? formatTimetableDate(firstClass.scheduleEndDate) : formatTimetableDate(firstClass.startsAt)}. View the student timetable for class, exam, and next-level report-back dates.`, audience: "class", classId: firstClass.classId }); }
    catch (error) { console.error("Timetable published, but class notification failed", error); }
  } else if (firstClass.teacherId) {
    try { await notifyOne(firstClass.teacherId, "Class timetable was not approved", `“${firstClass.title}” was declined.${input.note ? ` Reviewer note: ${input.note}` : " Please contact the academic office."}`); }
    catch (error) { console.error("Timetable declined, but teacher notification failed", error); }
  }
  for (const path of ["/student", "/student/timetable", "/teacher", "/teacher/timetable", "/admin", "/admin/timetable", "/hoc", "/hoc/timetable"]) revalidatePath(path);
  return NextResponse.json({ ok: true, status });
}
