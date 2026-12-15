import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard, GlassButton } from "@/components/ui/glass";
import { AdminSessionCreate } from "@/components/admin-session-create";
import { db } from "@/db";
import { classes, departments, exams, timetableSessions, users } from "@/db/schema";
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import Link from "next/link";
import { formatSchoolDateTime } from "@/lib/school-time";
import { MailAccessCard } from "@/components/mail-access-card";
import { WeeklyClassTimetable, type WeeklyClass } from "@/components/weekly-class-timetable";

const nav = [
  { href: "/hoc", label: "Dashboard", icon: "🏠" },
  { href: "/hoc/reviews", label: "Public reviews", icon: "⭐" },
  { href: "/hoc/live-classes", label: "Live Classes", icon: "🎥" },
  { href: "/hoc/attendance", label: "Attendance", icon: "✅" },
  { href: "/hoc/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/hoc/timetable-approvals", label: "Timetable approvals", icon: "⏳" },
  { href: "/hoc/community", label: "Class discussions", icon: "💬" },
];

export default async function HocDashboard({ searchParams }: { searchParams: Promise<{ departmentId?: string }> }) {
  const user = await requireRole(["head_academics", "super_admin"]);
  const greetingName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.displayName || "there";
  const { departmentId = "" } = await searchParams;
  const [teacherCount, classCount, approvalCount, pendingExams, allDepts, schoolClasses, applicants, upcomingSessions] = await Promise.all([
    db.select({ total: count() }).from(users).where(eq(users.role, "teacher")),
    db.select({ total: count() }).from(classes),
    db.select({ total: count() }).from(exams).where(eq(exams.published, false)),
    db.select().from(exams).where(eq(exams.published, false)).limit(10),
    db
      .select({ id: departments.id, name: departments.name, code: departments.code, flagEmoji: departments.flagEmoji })
      .from(departments)
      .where(and(eq(departments.isLanguage, true), isNull(departments.deletedAt)))
      .orderBy(asc(departments.name)),
    db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId, teacherName: users.displayName }).from(classes).leftJoin(users, eq(classes.teacherId, users.id)).orderBy(asc(classes.name)),
    db.select({
      id: users.id,
      name: users.displayName,
      email: users.email,
      phone: users.phone,
      address: users.address,
      registrationNumber: users.registrationNumber,
      departmentId: users.departmentId,
      departmentName: departments.name,
      studyFormat: users.studyFormat,
      nextOfKinName: users.nextOfKinName,
      nextOfKinPhone: users.nextOfKinPhone,
    }).from(users).leftJoin(departments, eq(users.departmentId, departments.id))
      .where(and(eq(users.role, "applicant"), isNull(users.deletedAt), departmentId === "unassigned" ? isNull(users.departmentId) : departmentId ? eq(users.departmentId, departmentId) : undefined))
      .orderBy(asc(departments.name), asc(users.createdAt)).limit(100),
    db.select({
      id: timetableSessions.id,
      title: timetableSessions.title,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      classId: timetableSessions.classId,
      meetUrl: timetableSessions.meetUrl,
      room: timetableSessions.room,
      deliveryMode: timetableSessions.deliveryMode,
      liveStartedAt: timetableSessions.liveStartedAt,
      liveEndedAt: timetableSessions.liveEndedAt,
      className: classes.name,
      teacherName: users.displayName,
      publicationStatus: timetableSessions.publicationStatus,
      scheduleType: timetableSessions.scheduleType,
    }).from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id))
      .where(and(gt(timetableSessions.startsAt, new Date()), sql`${timetableSessions.startsAt} <= ${new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)}`))
      .orderBy(asc(timetableSessions.startsAt)).limit(100),
  ]);

  return (
    <PortalShell title="Head of Academics & Languages" nav={nav}>
      <MailAccessCard />
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="display-font text-3xl font-bold">Head of Languages & Academics</h1>
          <p className="text-sm opacity-60">Welcome, <span className="portal-greeting-name">{greetingName}</span>. Supervise language departments, review weekly timetables, and manage academic progress.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/hoc/results">
            <GlassButton>Review and publish results</GlassButton>
          </Link>
          <Link href="/teacher/exams#correct-published-mark">
            <GlassButton>Correct published marks</GlassButton>
          </Link>
          <Link href="/hoc/live-classes">
            <GlassButton className="bg-red-600/80 text-white font-semibold">
              🎥 Live Classes Hub
            </GlassButton>
          </Link>
        </div>
      </div>

      <WeeklyClassTimetable sessions={upcomingSessions.map((session): WeeklyClass => ({
        id: session.id, title: session.title, startsAt: session.startsAt, endsAt: session.endsAt,
        deliveryMode: session.deliveryMode as "online" | "physical", room: session.room, meetUrl: session.meetUrl,
        className: session.className, teacherName: session.teacherName, publicationStatus: session.publicationStatus,
        scheduleType: session.scheduleType,
      }))} href="/hoc/timetable" />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Language Teachers</div>
          <div className="text-3xl font-bold text-[var(--brand-primary)] mt-1">{teacherCount[0]?.total ?? 0}</div>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Language Departments</div>
          <div className="text-3xl font-bold text-emerald-400 mt-1">{allDepts.length}</div>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Active Classes</div>
          <div className="text-3xl font-bold text-[var(--brand-accent)] mt-1">{classCount[0]?.total ?? 0}</div>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Pending Approvals</div>
          <div className="text-3xl font-bold text-[var(--warning)] mt-1">{approvalCount[0]?.total ?? 0}</div>
        </GlassCard>
      </div>

      {/* Schedule Live Class */}
      <GlassCard className="mt-5 p-6" strong>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-xl">🎥</span>
            <h2 className="font-semibold text-lg">Create a class timetable</h2>
          </div>
          <Link href="/hoc/live-classes" className="text-xs text-indigo-400 underline hover:text-indigo-300">
            View all live classes ↗
          </Link>
        </div>
        <p className="mb-4 text-sm opacity-70">
          Set the agreed class day, date, time and format for one dedicated class. The timetable is sent for approval first. Add a Google Meet link separately after an online timetable is approved.
        </p>
        <AdminSessionCreate
          departments={allDepts}
          classes={schoolClasses}
        />
      </GlassCard>

      {/* Upcoming online meetings */}
      <GlassCard className="mt-5 p-6" strong>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold">Online Google Meet sessions</h2>
          <Link href="/hoc/live-classes" className="text-xs text-indigo-400 underline">
            Manage Online Sessions
          </Link>
        </div>
        {upcomingSessions.filter((session) => session.deliveryMode === "online" && session.meetUrl).length ? (
          <ul className="space-y-2 text-sm">
            {upcomingSessions.filter((session) => session.deliveryMode === "online" && session.meetUrl).map((session) => {
              const isLive = Boolean(session.liveStartedAt && !session.liveEndedAt);
              return (
                <li
                  key={session.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 border transition-colors ${
                    isLive ? "border-emerald-500 bg-emerald-950/20" : "border-white/10 bg-white/5"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {isLive && (
                      <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" title="Live Now" />
                    )}
                    <span>
                      {formatSchoolDateTime(session.startsAt)} · <strong>{session.title}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {session.meetUrl && (
                      <a
                        className="rounded-lg bg-emerald-600/80 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                        href={`/api/portal/sessions/${session.id}/join`}
                      >
                        🎥 {isLive ? "Join Live Meet" : "Launch Google Meet"}
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm opacity-65">No online meeting links have been scheduled this week. Set the class timetable first, then attach a Meet link to online classes.</p>
        )}
      </GlassCard>

      {/* Exam Approvals */}
      <GlassCard className="mt-5 p-6">
        <div className="font-semibold mb-3">Pending Exam Approvals</div>
        <ul className="space-y-2 text-sm">
          {pendingExams.length ? (
            pendingExams.map((exam) => (
              <li key={exam.id} className="glass px-3 py-2 flex items-center justify-between">
                <span>{exam.title}</span>
                <span className="text-xs opacity-60">Awaiting academic review</span>
              </li>
            ))
          ) : (
            <li className="glass px-3 py-2">No exams are awaiting review.</li>
          )}
        </ul>
      </GlassCard>

      {/* Applicant Overview */}
      <GlassCard className="mt-5 p-6" strong>
        <h2 className="mb-2 font-semibold">Applicant overview (view only)</h2>
        <p className="mb-3 text-sm opacity-65">Applications are stored in User Management as accounts with the Applicant role. Filter them by the language selected on the application; admission approval remains with the school administrator.</p>
        <form method="get" className="mb-4 flex flex-wrap gap-2">
          <select name="departmentId" defaultValue={departmentId} className="glass min-w-56 px-3 py-2.5">
            <option value="">All language departments</option>
            <option value="unassigned">Department unassigned</option>
            {allDepts.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}
          </select>
          <button type="submit" className="glass rounded-xl px-4 py-2.5 font-semibold">Filter applicants</button>
          {departmentId && <Link href="/hoc" className="glass rounded-xl px-4 py-2.5">Clear</Link>}
        </form>
        {applicants.length ? (
          <ul className="space-y-2 text-sm">
            {applicants.map((applicant) => (
              <li key={applicant.id} className="rounded-xl bg-white/5 p-3">
                <strong>{applicant.name}</strong> · <strong className="text-[var(--brand-accent)]">{applicant.departmentName ?? "Department not assigned"}</strong> · {applicant.registrationNumber} · {applicant.email} · {applicant.phone}
                <div className="mt-1 text-xs opacity-70">
                  {applicant.address} · Next of kin: {applicant.nextOfKinName} {applicant.nextOfKinPhone} · {applicant.studyFormat?.replaceAll("_", " ") ?? "Study format pending"}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm opacity-65">No applications awaiting review.</p>
        )}
      </GlassCard>
    </PortalShell>
  );
}
