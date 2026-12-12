import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { classes, enrolments, timetableSessions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSupportedMeetingUrl } from "@/lib/meeting-links";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";

export async function GET(_request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { sessionId } = await params;
  const [session] = await db.select({
    id: timetableSessions.id,
    classId: timetableSessions.classId,
    teacherId: timetableSessions.teacherId,
    meetUrl: timetableSessions.meetUrl,
    deliveryMode: timetableSessions.deliveryMode,
    startsAt: timetableSessions.startsAt,
    endsAt: timetableSessions.endsAt,
    publicationStatus: timetableSessions.publicationStatus,
  }).from(timetableSessions).where(eq(timetableSessions.id, sessionId)).limit(1);
  if (!session) return NextResponse.json({ error: "Class session not found" }, { status: 404 });
  if (session.deliveryMode !== "online") return NextResponse.json({ error: "This is a physical class and has no online meeting link." }, { status: 409 });
  let meetUrl: URL;
  try {
    meetUrl = new URL(session.meetUrl ?? "");
  } catch {
    return NextResponse.json({ error: "An online meeting link has not been assigned to this class" }, { status: 409 });
  }
  if (!isSupportedMeetingUrl(meetUrl.href)) {
    return NextResponse.json({ error: "A supported meeting link has not been assigned to this class" }, { status: 409 });
  }

  if (user.role === "student") {
    if (session.publicationStatus !== "published") return NextResponse.json({ error: "This class timetable has not been approved yet" }, { status: 403 });
    const financeAccess = await getStudentFinanceAccess(user.id);
    if (!financeAccess.canLearn) return NextResponse.json({ error: "Clear your fees or ask an administrator to record an access exception before joining classes" }, { status: 403 });
    // If assigned to a specific class, verify enrolment
    if (session.classId) {
      const [enrollment] = await db.select({ id: enrolments.id }).from(enrolments)
        .where(and(eq(enrolments.classId, session.classId), eq(enrolments.studentId, user.id), eq(enrolments.status, "active"))).limit(1);
      if (!enrollment) {
        return NextResponse.json({ error: "You are not enrolled in this class" }, { status: 403 });
      }
    }
    // If session.classId is null, it is an open school/department live session; active student can join.
  } else if (user.role === "teacher") {
    const [schoolClass] = session.classId
      ? await db.select({ teacherId: classes.teacherId }).from(classes).where(eq(classes.id, session.classId)).limit(1)
      : [];
    if (session.teacherId !== user.id && schoolClass?.teacherId !== user.id) {
      return NextResponse.json({ error: "You are not assigned to this class" }, { status: 403 });
    }
  } else if (!["head_academics", "super_admin", "admin"].includes(user.role)) {
    return NextResponse.json({ error: "Portal access required" }, { status: 403 });
  }
  return NextResponse.redirect(meetUrl, 302);
}
