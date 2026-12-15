import { and, asc, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { requireRole } from "@/lib/rbac";
import { db } from "@/db";
import { classes, timetableSessions } from "@/db/schema";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { formatSchoolDateTime, formatSchoolTime } from "@/lib/school-time";
import Link from "next/link";
import { TeacherMeetingLink } from "@/components/teacher-meeting-link";

const nav = [
  { href: "/teacher", label: "Dashboard", icon: "🏠" },
  { href: "/teacher/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/teacher/attendance", label: "Attendance", icon: "✅" },
  { href: "/teacher/exams", label: "Exams", icon: "📝" },
];

export const dynamic = "force-dynamic";

export default async function TeacherTimetablePage() {
  const user = await requireRole(["teacher", "head_academics", "super_admin"]);
  const sessions = await db.select({
    id: timetableSessions.id,
    title: timetableSessions.title,
    startsAt: timetableSessions.startsAt,
    endsAt: timetableSessions.endsAt,
    room: timetableSessions.room,
    deliveryMode: timetableSessions.deliveryMode,
    meetUrl: timetableSessions.meetUrl,
    className: classes.name,
    hasMeeting: timetableSessions.meetUrl,
    publicationStatus: timetableSessions.publicationStatus,
  }).from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .where(and(eq(timetableSessions.teacherId, user.id), isNotNull(timetableSessions.classId), gt(timetableSessions.endsAt, new Date()), inArray(timetableSessions.publicationStatus, ["published", "pending"])))
    .orderBy(asc(timetableSessions.startsAt)).limit(100);
  return (
    <PortalShell title="Teacher Timetable" nav={nav}>
      <h1 className="display-font mb-2 text-3xl font-bold">My teaching timetable</h1>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm opacity-70">Upcoming sessions scheduled for your assigned classes.</p>
        <Link href="/teacher#schedule-class" className="btn-glass btn-glass-primary inline-flex w-full justify-center px-4 py-2 sm:w-auto">Schedule a class</Link>
      </div>
      <div className="grid gap-3">
        {sessions.length ? sessions.map((session) => (
          <GlassCard key={session.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-[min(100%,34rem)] flex-1"><h2 className="font-semibold">{session.title}</h2><p className="text-sm opacity-70">{session.className ?? "School session"} · {formatSchoolDateTime(session.startsAt)} to {formatSchoolTime(session.endsAt)} · {session.deliveryMode === "online" ? "Online" : "Physical"}{session.room ? ` · ${session.room}` : ""}</p><p className={`mt-1 text-xs font-semibold ${session.publicationStatus === "published" ? "text-emerald-700" : session.publicationStatus === "rejected" ? "text-red-700" : "text-amber-700"}`}>{session.publicationStatus === "published" ? "Approved and published to students" : session.publicationStatus === "rejected" ? "Declined by reviewer" : "Waiting for admin or Head of Academics approval"}</p>{session.deliveryMode === "online" && !session.meetUrl && session.publicationStatus !== "rejected" && <TeacherMeetingLink sessionId={session.id} />}</div>
            {session.deliveryMode === "online" && session.meetUrl ? <a href={`/api/portal/sessions/${session.id}/join`} className="btn-glass btn-glass-primary rounded-xl px-4 py-2 font-semibold">Join class</a> : session.deliveryMode === "physical" ? <span className="text-sm opacity-70">Physical class</span> : <span className="text-sm opacity-60">Meet link pending</span>}
          </GlassCard>
        )) : <GlassCard className="p-5 text-sm opacity-70">No upcoming sessions are assigned to you.</GlassCard>}
      </div>
    </PortalShell>
  );
}
