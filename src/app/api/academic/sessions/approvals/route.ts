import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { notifyOne, notifySchoolAudience } from "@/lib/notification-delivery";

const canReview = (role: string) => ["admin", "super_admin", "head_academics"].includes(role);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canReview(user.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  const sessions = await db.select({ id: timetableSessions.id, title: timetableSessions.title, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, meetUrl: timetableSessions.meetUrl, room: timetableSessions.room, classId: timetableSessions.classId, className: classes.name, teacherId: timetableSessions.teacherId, teacherName: users.displayName, teacherEmail: users.email, createdAt: timetableSessions.createdAt })
    .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id))
    .where(eq(timetableSessions.publicationStatus, "pending")).orderBy(asc(timetableSessions.startsAt)).limit(200);
  return NextResponse.json({ sessions });
}

export async function PATCH(request: Request) {
  const reviewer = await getCurrentUser();
  if (!reviewer) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canReview(reviewer.role)) return NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = z.object({ sessionId: z.string().uuid(), decision: z.enum(["approve", "reject"]), note: z.string().trim().max(500).optional() }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const [session] = await db.select({ id: timetableSessions.id, title: timetableSessions.title, classId: timetableSessions.classId, teacherId: timetableSessions.teacherId, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
    .from(timetableSessions).where(and(eq(timetableSessions.id, parsed.data.sessionId), eq(timetableSessions.publicationStatus, "pending"))).limit(1);
  if (!session) return NextResponse.json({ error: "This timetable is no longer pending review" }, { status: 409 });
  if (parsed.data.decision === "approve" && !session.classId) return NextResponse.json({ error: "Only a timetable assigned to a specific class can be approved for students" }, { status: 409 });
  const status = parsed.data.decision === "approve" ? "published" : "rejected";
  const now = new Date();
  const [updated] = await db.update(timetableSessions).set({ publicationStatus: status, approvedBy: reviewer.id, approvedAt: now })
    .where(and(eq(timetableSessions.id, session.id), eq(timetableSessions.publicationStatus, "pending"))).returning({ id: timetableSessions.id });
  if (!updated) return NextResponse.json({ error: "This timetable has already been reviewed" }, { status: 409 });
  await db.insert(auditLogs).values({ actorId: reviewer.id, action: parsed.data.decision === "approve" ? "approve_class_timetable" : "reject_class_timetable", entityType: "timetable_session", entityId: session.id, after: { status, note: parsed.data.note ?? null } });
  if (parsed.data.decision === "approve" && session.classId) {
    try { await notifySchoolAudience({ title: `Class timetable approved: ${session.title}`, body: `Your class meets ${session.startsAt.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })}. Open your student timetable to view details and join.`, audience: "class", classId: session.classId }); }
    catch (error) { console.error("Timetable published, but class notifications failed", error instanceof Error ? error.message : "unknown error"); }
  } else if (session.teacherId) {
    try { await notifyOne(session.teacherId, "Class timetable was not approved", `“${session.title}” was declined.${parsed.data.note ? ` Reviewer note: ${parsed.data.note}` : " Please contact the academic office."}`); }
    catch (error) { console.error("Timetable declined, but teacher notification failed", error instanceof Error ? error.message : "unknown error"); }
  }
  return NextResponse.json({ ok: true, status });
}
