import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminSessionCreate } from "@/components/admin-session-create";
import Link from "next/link";
import { db } from "@/db";
import { classes, enrolments, exams, timetableSessions } from "@/db/schema";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { formatSchoolDateTime } from "@/lib/school-time";

const nav = [
  { href: "/teacher", label: "Dashboard", icon: "🏠" },
  { href: "/teacher/assignments", label: "Assignments", icon: "🗂️" },
  { href: "/teacher/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/teacher/classes", label: "My Classes", icon: "📚" },
  { href: "/teacher/attendance", label: "Attendance", icon: "✅" },
  { href: "/teacher/materials", label: "Materials", icon: "📄" },
  { href: "/teacher/exams", label: "Exams", icon: "📝" },
  { href: "/teacher/community", label: "Class discussions", icon: "💬" },
  { href: "/teacher/live", label: "Live Classes", icon: "🎥" },
  { href: "/teacher/student-documents", label: "Student document stamps", icon: "🪪" },
];

export default async function TeacherDashboard() {
  const user = await requireRole(["teacher", "head_academics", "super_admin"]);
  const greetingName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.displayName || "there";
  const [teacherClasses, studentCount, pendingExams, upcomingSessions] = await Promise.all([
    db.select().from(classes).where(and(eq(classes.teacherId, user.id), isNull(classes.deletedAt))),
    db.select({ total: count() })
      .from(enrolments)
      .innerJoin(classes, eq(enrolments.classId, classes.id))
      .where(eq(classes.teacherId, user.id)),
    db.select({ total: count() }).from(exams).where(and(eq(exams.teacherId, user.id), eq(exams.published, false))),
    db.select().from(timetableSessions).where(and(eq(timetableSessions.teacherId, user.id), gt(timetableSessions.startsAt, new Date()))).orderBy(timetableSessions.startsAt).limit(5),
  ]);
  return (
    <PortalShell title="Teacher Portal" nav={nav}>
      <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="display-font text-3xl font-bold">Teacher Dashboard</h1>
          <p className="text-sm opacity-60">Welcome, {greetingName}. Your classes and tasks are ready.</p>
        </div>
        <a className="btn-glass btn-glass-primary inline-flex w-full items-center justify-center px-4 py-2 sm:w-auto" href="#schedule-class">Schedule a class</a>
      </div>

      <GlassCard id="schedule-class" className="mb-6 scroll-mt-4 p-4 sm:p-6" strong>
        <h2 className="mb-2 font-semibold">Schedule a class or meeting</h2>
        <p className="mb-4 text-sm opacity-70">Choose one of your assigned classes. Only students enrolled in that class receive its scheduled and live class notifications.</p>
        <div className="min-w-0">
          <AdminSessionCreate classes={teacherClasses.map(({ id, name }) => ({ id, name }))} classRequired={user.role === "teacher"} />
        </div>
      </GlassCard>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <GlassCard className="p-5"><div className="text-xs font-semibold opacity-60 uppercase">My Classes</div><div className="text-3xl font-bold text-[var(--brand-primary)] mt-1">{teacherClasses.length}</div></GlassCard>
        <GlassCard className="p-5"><div className="text-xs font-semibold opacity-60 uppercase">Students</div><div className="text-3xl font-bold text-[var(--brand-accent)] mt-1">{studentCount[0]?.total ?? 0}</div></GlassCard>
        <GlassCard className="p-5"><div className="text-xs font-semibold opacity-60 uppercase">Exams to Review</div><div className="text-3xl font-bold text-[var(--warning)] mt-1">{pendingExams[0]?.total ?? 0}</div></GlassCard>
        <GlassCard className="p-5"><div className="text-xs font-semibold opacity-60 uppercase">Upcoming Sessions</div><div className="text-3xl font-bold text-[var(--success)] mt-1">{upcomingSessions.length}</div></GlassCard>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        <GlassCard className="p-5">
          <div className="font-semibold mb-3">My Classes</div>
          <ul className="space-y-2 text-sm">
            {teacherClasses.length ? teacherClasses.map((schoolClass) => (
              <li key={schoolClass.id} className="glass px-3 py-2 flex items-center justify-between">
                <span>{schoolClass.name}</span>
                <Link href="/teacher/classes" className="text-xs font-semibold hover:underline">Open</Link>
              </li>
            )) : <li className="glass px-3 py-2">No classes are assigned to your account yet.</li>}
          </ul>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="font-semibold mb-3">Upcoming Sessions</div>
          <ul className="space-y-2 text-sm">
            {upcomingSessions.length ? upcomingSessions.map((session) => (
              <li key={session.id} className="glass px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span>{formatSchoolDateTime(session.startsAt)} · {session.title}</span>
                {session.meetUrl && <a href={`/api/portal/sessions/${session.id}/join`} className="font-semibold hover:underline">Join Meet</a>}
              </li>
            )) : <li className="glass px-3 py-2">No upcoming sessions are scheduled.</li>}
          </ul>
          <div className="mt-4">
            <Link href="/teacher/attendance" className="btn-glass btn-glass-primary inline-flex w-full justify-center px-4 py-2">Take Attendance</Link>
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <div className="font-semibold mb-3">Quick Actions</div>
        <div className="flex flex-wrap gap-3">
          <Link href="/teacher/materials" className="btn-glass inline-flex items-center px-4 py-2">Upload Material</Link>
          <Link href="/teacher/exams" className="btn-glass inline-flex items-center px-4 py-2">Create or Review Exams</Link>
          <Link href="/teacher/exams" className="btn-glass inline-flex items-center px-4 py-2">Mark Submissions</Link>
          <Link href="/teacher/exams" className="btn-glass inline-flex items-center px-4 py-2">Publish Results</Link>
        </div>
      </GlassCard>
    </PortalShell>
  );
}
