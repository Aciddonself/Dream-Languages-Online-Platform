import { and, eq, gt, lt, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, attendance, classes, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSupportedMeetingUrl } from "@/lib/meeting-links";
import { revalidatePath } from "next/cache";
import { notifySchoolAudience } from "@/lib/notification-delivery";

export const dynamic = "force-dynamic";
const schema = z.object({
  title: z.string().trim().min(1).max(160),
  classId: z.string().uuid(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  durationMinutes: z.number().int().min(30).max(240),
  room: z.string().trim().max(160).optional(),
  deliveryMode: z.enum(["online", "physical"]),
  meetUrl: z.string().trim().url().optional().or(z.literal("")),
  publicationStatus: z.enum(["published", "unpublished"]),
}).strict().refine((data) => data.endsAt > data.startsAt, { path: ["endsAt"], message: "End time must be after start time" }).refine((data) => !data.meetUrl || (data.deliveryMode === "online" && isSupportedMeetingUrl(data.meetUrl)), { path: ["meetUrl"], message: "Only online classes can have a supported meeting link" });

function kampalaClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)])) as { year: number; month: number; day: number; hour: number; minute: number };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin", "head_academics"].includes(actor.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  const { sessionId } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (input.startsAt <= new Date()) return NextResponse.json({ error: "Choose a future class start time" }, { status: 400 });
  const start = kampalaClock(input.startsAt); const end = kampalaClock(input.endsAt);
  const duration = input.endsAt.getTime() - input.startsAt.getTime();
  if (duration !== input.durationMinutes * 60_000) return NextResponse.json({ error: "The selected duration does not match the calculated class end time" }, { status: 400 });
  const valid = start.hour >= 8 && start.hour < 20 && [0, 15, 30, 45].includes(start.minute)
    && duration >= 30 * 60_000 && duration <= 4 * 60 * 60_000 && duration % (15 * 60_000) === 0
    && start.year === end.year && start.month === end.month && start.day === end.day
    && (end.hour < 20 || (end.hour === 20 && end.minute === 0));
  if (!valid) return NextResponse.json({ error: "Use a 15-minute start and a 30-minute to 4-hour duration. The class must finish by 8:00 p.m. East Africa Time." }, { status: 400 });

  const [existing] = await db.select().from(timetableSessions).where(eq(timetableSessions.id, sessionId)).limit(1);
  if (!existing) return NextResponse.json({ error: "Timetable session not found" }, { status: 404 });
  if (existing.liveStartedAt && !existing.liveEndedAt) return NextResponse.json({ error: "End the live class before changing its schedule" }, { status: 409 });
  const [schoolClass] = await db.select({ id: classes.id, teacherId: classes.teacherId, deletedAt: classes.deletedAt })
    .from(classes).where(eq(classes.id, input.classId)).limit(1);
  if (!schoolClass || schoolClass.deletedAt || !schoolClass.teacherId) return NextResponse.json({ error: "Choose an active class with an assigned teacher" }, { status: 409 });
  const [teacher] = await db.select({ id: users.id, role: users.role, status: users.status, deletedAt: users.deletedAt }).from(users).where(eq(users.id, schoolClass.teacherId)).limit(1);
  if (!teacher || teacher.role !== "teacher" || teacher.deletedAt || !["active", "registered"].includes(teacher.status)) return NextResponse.json({ error: "The selected class has no active assigned teacher" }, { status: 409 });
  const conflicts = await db.select({ id: timetableSessions.id }).from(timetableSessions).where(and(
    ne(timetableSessions.id, sessionId), eq(timetableSessions.teacherId, teacher.id),
    lt(timetableSessions.startsAt, input.endsAt), gt(timetableSessions.endsAt, input.startsAt),
    ne(timetableSessions.publicationStatus, "unpublished"),
  )).limit(1);
  if (conflicts.length) return NextResponse.json({ error: "This teacher already has a class during that time" }, { status: 409 });

  const [updated] = await db.update(timetableSessions).set({
    title: input.title, classId: schoolClass.id, teacherId: teacher.id,
    startsAt: input.startsAt, endsAt: input.endsAt, room: input.room || null,
    deliveryMode: input.deliveryMode, meetUrl: input.deliveryMode === "online" ? input.meetUrl || null : null, publicationStatus: input.publicationStatus,
    approvedBy: actor.id, approvedAt: new Date(),
  }).where(eq(timetableSessions.id, existing.id)).returning({ id: timetableSessions.id });
  await db.insert(auditLogs).values({ actorId: actor.id, action: "update_class_timetable", entityType: "timetable_session", entityId: updated.id,
    before: { title: existing.title, classId: existing.classId, startsAt: existing.startsAt, endsAt: existing.endsAt, deliveryMode: existing.deliveryMode, meetUrl: existing.meetUrl, publicationStatus: existing.publicationStatus },
    after: { title: input.title, classId: schoolClass.id, teacherId: teacher.id, startsAt: input.startsAt, endsAt: input.endsAt, deliveryMode: input.deliveryMode, meetUrl: input.deliveryMode === "online" ? input.meetUrl || null : null, publicationStatus: input.publicationStatus } });
  if (input.publicationStatus === "published" && schoolClass.id) {
    try { await notifySchoolAudience({ title: `Timetable updated: ${input.title}`, body: `Your class schedule has been updated for ${input.startsAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}.`, audience: "class", classId: schoolClass.id }); }
    catch (error) { console.error("Timetable was updated, but notification delivery failed", error); }
  }
  revalidatePath("/timetable"); revalidatePath("/student/timetable"); revalidatePath("/teacher/timetable"); revalidatePath("/hoc/timetable"); revalidatePath("/admin/timetable");
  return NextResponse.json({ ok: true, publicationStatus: input.publicationStatus });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin", "head_academics"].includes(actor.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  const { sessionId } = await params;
  const [session] = await db.select().from(timetableSessions).where(eq(timetableSessions.id, sessionId)).limit(1);
  if (!session) return NextResponse.json({ error: "Timetable session not found" }, { status: 404 });
  const [hasAttendance] = await db.select({ id: attendance.id }).from(attendance).where(eq(attendance.sessionId, session.id)).limit(1);
  if (session.liveStartedAt && !session.liveEndedAt) return NextResponse.json({ error: "End the live class before deleting its timetable entry" }, { status: 409 });
  if (hasAttendance) {
    await db.update(timetableSessions).set({ publicationStatus: "unpublished", approvedBy: actor.id, approvedAt: new Date() }).where(eq(timetableSessions.id, session.id));
  } else {
    await db.delete(timetableSessions).where(eq(timetableSessions.id, session.id));
  }
  await db.insert(auditLogs).values({ actorId: actor.id, action: hasAttendance ? "unpublish_class_timetable" : "delete_class_timetable", entityType: "timetable_session", entityId: session.id,
    before: { title: session.title, classId: session.classId, startsAt: session.startsAt, endsAt: session.endsAt, publicationStatus: session.publicationStatus },
    after: hasAttendance ? { publicationStatus: "unpublished", reason: "Preserved session because attendance records exist" } : null });
  revalidatePath("/timetable"); revalidatePath("/student/timetable"); revalidatePath("/teacher/timetable"); revalidatePath("/hoc/timetable"); revalidatePath("/admin/timetable");
  return NextResponse.json({ ok: true, removedFromWebsite: true, preservedForAttendance: Boolean(hasAttendance) });
}
