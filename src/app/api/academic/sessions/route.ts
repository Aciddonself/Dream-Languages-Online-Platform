import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { isSupportedMeetingUrl } from "@/lib/meeting-links";
import { notifySchoolAudience } from "@/lib/notification-delivery";

const schema = z.object({
  title: z.string().trim().min(1).max(160),
  classId: z.string().uuid(),
  departmentId: z.string().uuid().optional().or(z.literal("")),
  teacherId: z.string().uuid().optional().or(z.literal("")),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  room: z.string().trim().max(160).optional(),
  deliveryMode: z.enum(["online", "physical"]).default("physical"),
  meetUrl: z.string().trim().url().optional().or(z.literal("")),
  recurring: z.boolean().default(false),
  recurrenceCount: z.coerce.number().int().min(2).max(52).default(8),
  publishToWebsite: z.boolean().default(true),
}).refine((data) => data.endsAt > data.startsAt, {
  message: "Session end must be after its start",
  path: ["endsAt"],
}).refine((data) => !data.meetUrl || (data.deliveryMode === "online" && isSupportedMeetingUrl(data.meetUrl)), {
  message: "Only online classes can have a supported meeting link",
  path: ["meetUrl"],
});

function kampalaClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)])) as {
    year: number; month: number; day: number; hour: number; minute: number;
  };
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["super_admin", "head_academics", "teacher", "admin"].includes(user.role)) {
    return NextResponse.json({ error: "Academic scheduling access required" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { title, classId, departmentId, teacherId, startsAt, endsAt, room, deliveryMode, recurring, recurrenceCount, publishToWebsite } = parsed.data;
  const meetUrl = deliveryMode === "online" ? parsed.data.meetUrl || "" : "";
  if (startsAt <= new Date()) {
    return NextResponse.json({ error: "Choose a future start time for the class" }, { status: 400 });
  }
  const startClock = kampalaClock(startsAt);
  const endClock = kampalaClock(endsAt);
  const duration = endsAt.getTime() - startsAt.getTime();
  const isSelectableStartTime = startClock.hour >= 8
    && startClock.hour < 20
    && [0, 15, 30, 45].includes(startClock.minute);
  const endsByEightPm = endClock.hour < 20 || (endClock.hour === 20 && endClock.minute === 0);
  const sameKampalaDate = startClock.year === endClock.year && startClock.month === endClock.month && startClock.day === endClock.day;
  const isSchoolDuration = duration >= 30 * 60_000 && duration <= 4 * 60 * 60_000 && duration % (15 * 60_000) === 0;
  const isValidSchoolSlot = isSelectableStartTime
    && isSchoolDuration
    && endsByEightPm
    && sameKampalaDate;
  if (!isValidSchoolSlot) {
    return NextResponse.json({ error: "Choose a 15-minute start time and a duration from 30 minutes to 4 hours. Classes must finish by 8:00 p.m. East Africa Time." }, { status: 400 });
  }

  let schoolClass: { id: string; teacherId: string | null; departmentId: string | null } | undefined;
  if (classId) {
    [schoolClass] = await db.select({ id: classes.id, teacherId: classes.teacherId, departmentId: classes.departmentId })
      .from(classes).where(and(eq(classes.id, classId), isNull(classes.deletedAt))).limit(1);
    if (!schoolClass) return NextResponse.json({ error: "Class not found" }, { status: 404 });
    if (departmentId && schoolClass.departmentId !== departmentId) {
      return NextResponse.json({ error: "Choose a class within the selected department" }, { status: 400 });
    }
  }

  let sessionTeacherId: string | null = null;
  if (schoolClass) {
    if (!schoolClass.teacherId) {
      return NextResponse.json({ error: "Assign an active teacher to this class before scheduling it." }, { status: 409 });
    }
    if (user.role === "teacher" && schoolClass.teacherId !== user.id) {
      return NextResponse.json({ error: "You can only schedule your own assigned classes." }, { status: 403 });
    }
    if (teacherId && teacherId !== schoolClass.teacherId) {
      return NextResponse.json({ error: "The selected teacher does not own this class. Select the class’s assigned teacher." }, { status: 409 });
    }
    const [classTeacher] = await db.select({ id: users.id, role: users.role, status: users.status, deletedAt: users.deletedAt })
      .from(users).where(eq(users.id, schoolClass.teacherId)).limit(1);
    if (!classTeacher || classTeacher.role !== "teacher" || !["active", "registered"].includes(classTeacher.status) || classTeacher.deletedAt) {
      return NextResponse.json({ error: "This class does not have an active assigned teacher." }, { status: 409 });
    }
    sessionTeacherId = classTeacher.id;
  } else if (user.role === "teacher") {
    return NextResponse.json({ error: "Select one of your assigned classes before scheduling. If your class list is empty, ask an administrator to assign your account to a class in Admin → Users." }, { status: 400 });
  } else if (teacherId) {
    const [assignedTeacher] = await db.select({ id: users.id, role: users.role, status: users.status, deletedAt: users.deletedAt })
      .from(users).where(eq(users.id, teacherId)).limit(1);
    if (!assignedTeacher || !["teacher", "head_academics"].includes(assignedTeacher.role)
      || !["active", "registered"].includes(assignedTeacher.status) || assignedTeacher.deletedAt) {
      return NextResponse.json({ error: "Choose an active teacher or Head of Academics" }, { status: 400 });
    }
    sessionTeacherId = assignedTeacher.id;
  }

  const assignedTeacherId: string = sessionTeacherId ?? user.id;

  const occurrenceCount = recurring ? recurrenceCount : 1;
  const occurrences = Array.from({ length: occurrenceCount }, (_, index) => ({
    startsAt: new Date(startsAt.getTime() + index * 7 * 24 * 60 * 60_000),
    endsAt: new Date(endsAt.getTime() + index * 7 * 24 * 60 * 60_000),
  }));
  const firstStart = occurrences[0].startsAt;
  const lastEnd = occurrences[occurrences.length - 1].endsAt;
  const matchingAssignments = [eq(timetableSessions.teacherId, assignedTeacherId)];
  if (classId) matchingAssignments.push(eq(timetableSessions.classId, classId));
  const existingSessions = await db.select({ startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
    .from(timetableSessions)
    .where(and(
      or(...matchingAssignments),
      lt(timetableSessions.startsAt, lastEnd),
      gt(timetableSessions.endsAt, firstStart),
    ));
  const hasConflict = occurrences.some((occurrence) => existingSessions.some((existing) =>
    occurrence.startsAt < existing.endsAt && occurrence.endsAt > existing.startsAt
  ));
  if (hasConflict) {
    return NextResponse.json({ error: "The selected class or teacher already has a session during that time" }, { status: 409 });
  }

  const sessions = await db
    .insert(timetableSessions)
    .values(occurrences.map((occurrence) => ({
      title,
      classId: classId || null,
      teacherId: assignedTeacherId,
      startsAt: occurrence.startsAt,
      endsAt: occurrence.endsAt,
      room: room || null,
      deliveryMode,
      meetUrl: meetUrl || null,
      recurring,
      publicationStatus: user.role === "teacher" ? "pending" : publishToWebsite ? "published" : "unpublished",
      approvedBy: user.role === "teacher" ? null : user.id,
      approvedAt: user.role === "teacher" ? null : new Date(),
    })))
    .returning({ id: timetableSessions.id, title: timetableSessions.title, meetUrl: timetableSessions.meetUrl });

  let notifiedCount = 0;
  if (user.role !== "teacher" && publishToWebsite) try {
    const startLabel = startsAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" });
    notifiedCount = await notifySchoolAudience({
      title: `Class timetable: ${title}`,
      body: `${classId ? "Your class" : "A school wide class"} is ${deliveryMode} and starts ${startLabel}${recurring ? " and continues weekly" : ""}.${meetUrl ? " Open your timetable to join the scheduled online class." : " Open your timetable for class time and location."}`,
      audience: classId ? "class" : "all",
      classId: classId || null,
      excludeUserId: user.id,
    });
  } catch (error) {
    console.error("Class was scheduled, but notifications could not be delivered", error instanceof Error ? error.message : "unknown error");
  }
  if (user.role === "teacher") {
    await db.insert(auditLogs).values({ actorId: user.id, action: "submit_class_timetable_for_approval", entityType: "timetable_session", entityId: sessions[0].id, after: { classId: classId || null, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), occurrences: sessions.length } });
  }
  return NextResponse.json({ ok: true, publicationStatus: user.role === "teacher" ? "pending" : publishToWebsite ? "published" : "unpublished", message: user.role === "teacher" ? "Timetable submitted. It will appear to your assigned students after an administrator or Head of Academics approves it." : publishToWebsite ? "Class timetable published to its assigned class." : "Timetable saved as hidden. Publish it later from the admin timetable.", session: sessions[0], sessions, createdCount: sessions.length, notifiedCount }, { status: 201 });
}
