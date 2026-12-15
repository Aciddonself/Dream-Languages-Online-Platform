import { and, asc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import Link from "next/link";
import { AttendanceSessionPanel } from "@/components/attendance-session-panel";
import { AttendanceTrendChart } from "@/components/attendance-trend-chart";
import { GlassCard } from "@/components/ui/glass";
import { PortalShell } from "@/components/portal-shell";
import { db } from "@/db";
import { attendance, classes, departments, enrolments, timetableSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import { classAttendanceTrend } from "@/lib/attendance-trends";

export const dynamic = "force-dynamic";

const nav = [
  { href: "/hoc", label: "Dashboard", icon: "🏠" },
  { href: "/hoc/live-classes", label: "Live Classes", icon: "🎥" },
  { href: "/hoc/attendance", label: "Attendance", icon: "✅" },
  { href: "/hoc/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/hoc/community", label: "Class discussions", icon: "💬" },
];

export default async function HocAttendancePage({ searchParams }: { searchParams: Promise<{ departmentId?: string; studyMode?: string; q?: string }> }) {
  const actor = await requireRole(["head_academics", "super_admin", "admin"]);
  const { departmentId = "", studyMode = "", q = "" } = await searchParams;
  const search = q.trim().slice(0, 80);
  const languageDepartments = await db.select({ id: departments.id, name: departments.name }).from(departments)
    .where(and(eq(departments.isLanguage, true), isNull(departments.deletedAt))).orderBy(asc(departments.name));
  const since = new Date(new Date().getTime() - 7 * 24 * 60 * 60_000);
  const sessions = await db
    .select({
      id: timetableSessions.id,
      title: timetableSessions.title,
      className: classes.name,
      departmentName: departments.name,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      liveStartedAt: timetableSessions.liveStartedAt,
      liveEndedAt: timetableSessions.liveEndedAt,
      teacherCheckInAt: timetableSessions.teacherCheckInAt,
      teacherCheckOutAt: timetableSessions.teacherCheckOutAt,
      teacherAttendanceStatus: timetableSessions.teacherAttendanceStatus,
      meetUrl: timetableSessions.meetUrl,
    })
    .from(timetableSessions)
    .leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .leftJoin(departments, eq(classes.departmentId, departments.id))
    .where(and(
      gte(timetableSessions.endsAt, since),
      isNotNull(timetableSessions.classId), isNull(classes.deletedAt),
      departmentId === "unassigned" ? isNull(classes.departmentId) : departmentId ? eq(classes.departmentId, departmentId) : undefined,
    ))
    .orderBy(timetableSessions.startsAt)
    .limit(60);

  const completed = await db
    .select({ id: timetableSessions.id, classId: timetableSessions.classId, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
    .from(timetableSessions)
    .leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .where(and(isNotNull(timetableSessions.classId), isNotNull(timetableSessions.liveEndedAt), departmentId === "unassigned" ? isNull(classes.departmentId) : departmentId ? eq(classes.departmentId, departmentId) : undefined));
  const classIds: string[] = [...new Set<string>(completed.map((session: { classId: string | null }) => session.classId).filter((id: string | null): id is string => Boolean(id)))];
  const enrolledRows = classIds.length
    ? await db.select({ classId: enrolments.classId, studentId: enrolments.studentId }).from(enrolments)
      .innerJoin(users, eq(enrolments.studentId, users.id))
      .where(and(inArray(enrolments.classId, classIds), eq(enrolments.status, "active"), isNull(users.deletedAt), ne(users.status, "archived"),
        studyMode === "online" || studyMode === "physical" ? eq(users.studyMode, studyMode) : studyMode === "unspecified" ? isNull(users.studyMode) : undefined))
    : [];
  const countByClass = new Map<string, number>();
  for (const enrollment of enrolledRows) countByClass.set(enrollment.classId, (countByClass.get(enrollment.classId) ?? 0) + 1);
  const completedIds = completed.map((session) => session.id);
  const modeStudentIds: string[] = [...new Set<string>(enrolledRows.map((row) => row.studentId))];
  const records = completedIds.length && modeStudentIds.length
    ? await db.select({ sessionId: attendance.sessionId, studentId: attendance.studentId, status: attendance.status, checkInAt: attendance.checkInAt, checkOutAt: attendance.checkOutAt })
      .from(attendance).where(and(inArray(attendance.sessionId, completedIds), inArray(attendance.studentId, modeStudentIds)))
    : [];
  const trend = classAttendanceTrend(completed, records, new Map(completed.map((session) => [session.id, session.classId ? countByClass.get(session.classId) ?? 0 : 0])));
  const registeredStudents = await db.select({ id: users.id, name: users.displayName, firstName: users.firstName, lastName: users.lastName, registrationNumber: users.registrationNumber, studyMode: users.studyMode, status: users.status, departmentName: departments.name })
    .from(users).leftJoin(departments, eq(users.departmentId, departments.id))
    .where(and(eq(users.role, "student"), isNull(users.deletedAt), ne(users.status, "archived"),
      departmentId === "unassigned" ? isNull(users.departmentId) : departmentId ? eq(users.departmentId, departmentId) : undefined,
      studyMode === "online" || studyMode === "physical" ? eq(users.studyMode, studyMode) : studyMode === "unspecified" ? isNull(users.studyMode) : undefined,
      search ? or(ilike(users.displayName, `%${search}%`), ilike(users.registrationNumber, `%${search}%`), ilike(users.email, `%${search}%`)) : undefined))
    .orderBy(asc(departments.name), asc(users.displayName)).limit(500);

  return (
    <PortalShell title="Head of Academics & Languages" nav={nav}>
      <div className="mb-5">
        <h1 className="display-font text-3xl font-bold">School Attendance</h1>
        <p className="text-sm opacity-65">Review attendance trends across language classes and manage records for recent sessions.</p>
      </div>
      <form method="get" className="mb-5 flex flex-wrap gap-2">
        <input name="q" defaultValue={search} placeholder="Search registered learners" className="glass min-w-52 flex-1 px-3 py-2.5" />
        <select name="departmentId" defaultValue={departmentId} className="glass min-w-56 px-3 py-2.5">
          <option value="">All language departments</option>
          <option value="unassigned">Department unassigned</option>
          {languageDepartments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
        <select name="studyMode" defaultValue={studyMode} className="glass min-w-40 px-3 py-2.5" aria-label="Filter online or physical learners">
          <option value="">Online and physical</option><option value="online">Online students</option><option value="physical">Physical students</option><option value="unspecified">Mode not specified</option>
        </select>
        <button type="submit" className="glass rounded-xl px-4 py-2.5 font-semibold">Filter attendance</button>
        {(departmentId || studyMode || search) && <Link href="/hoc/attendance" className="glass rounded-xl px-4 py-2.5">Clear</Link>}
      </form>
      <AttendanceTrendChart title="School-wide attendance" months={trend} />
      <div className="mb-4 flex justify-end"><Link className="glass rounded-xl px-4 py-2.5 font-semibold" href={`/api/academic/attendance/weekly-report?week=${(() => { const date = new Date(Date.now() + 3 * 60 * 60_000); const day = date.getUTCDay() || 7; date.setUTCDate(date.getUTCDate() - day + 1); return date.toISOString().slice(0, 10); })()}`}>Download this week’s attendance PDF</Link></div>
      <GlassCard className="mb-5 overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3"><div><h2 className="font-semibold">Registered student directory</h2><p className="text-sm opacity-65">Online and physical learners stay in the same student registry.</p></div><span className="rounded-full border border-white/15 px-3 py-1 text-xs">{registeredStudents.length} shown</span></div>
        <div className="overflow-x-auto" role="region" aria-label="Registered student attendance directory" tabIndex={0}>
          <table className="w-full min-w-[760px] text-sm"><thead className="bg-white/5 text-left"><tr><th className="p-3">Student</th><th className="p-3">Registration number</th><th className="p-3">Language</th><th className="p-3">Study mode</th><th className="p-3">Account status</th></tr></thead>
            <tbody>{registeredStudents.map((student) => <tr key={student.id} className="border-t border-white/10"><td className="p-3 font-semibold">{student.name || [student.firstName, student.lastName].filter(Boolean).join(" ") || "Student"}</td><td className="p-3 font-mono text-xs">{student.registrationNumber ?? "Not assigned"}</td><td className="p-3">{student.departmentName ?? "Unassigned"}</td><td className="p-3"><span className="rounded-full border border-white/15 px-2.5 py-1 text-xs">{student.studyMode === "online" ? "Online" : student.studyMode === "physical" ? "Physical" : "Not specified"}</span></td><td className="p-3 capitalize">{student.status.replaceAll("_", " ")}</td></tr>)}{!registeredStudents.length && <tr><td colSpan={5} className="p-6 text-center opacity-65">No registered students match these filters.</td></tr>}</tbody>
          </table>
        </div>
      </GlassCard>
      <GlassCard className="mb-5 p-4 text-sm"><strong>Automatic and manual attendance:</strong> Students can check in and out from an active class. Teachers confirm those records, mark absences, or correct times manually in the session roster below. Use online or physical filters above to review each group.</GlassCard>
      <AttendanceSessionPanel sessions={sessions.map((session) => ({
        ...session,
        className: session.className ? `${session.departmentName ?? "Unassigned"} · ${session.className}` : session.className,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        liveStartedAt: session.liveStartedAt?.toISOString() ?? null,
        liveEndedAt: session.liveEndedAt?.toISOString() ?? null,
        teacherCheckInAt: session.teacherCheckInAt?.toISOString() ?? null,
        teacherCheckOutAt: session.teacherCheckOutAt?.toISOString() ?? null,
      }))} audience="teacher" canManageTeacherAttendance={actor.role !== "teacher"} />
    </PortalShell>
  );
}
