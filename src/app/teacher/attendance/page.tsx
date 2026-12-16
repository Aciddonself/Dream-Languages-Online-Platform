import { and, asc, count, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { AttendanceSessionPanel } from "@/components/attendance-session-panel";
import { AttendanceTrendChart } from "@/components/attendance-trend-chart";
import { PortalShell } from "@/components/portal-shell";
import { db } from "@/db";
import { attendance, classes, departments, enrolments, timetableSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import { classAttendanceTrend } from "@/lib/attendance-trends";
import { calculateAttendancePercent } from "@/lib/attendance";

export const dynamic = "force-dynamic";

const nav = [
  { href: "/teacher", label: "Dashboard", icon: "🏠" },
  { href: "/teacher/classes", label: "My Classes", icon: "📚" },
  { href: "/teacher/attendance", label: "Attendance", icon: "✅" },
  { href: "/teacher/materials", label: "Materials", icon: "📄" },
  { href: "/teacher/exams", label: "Exams", icon: "📝" },
  { href: "/teacher/community", label: "Class discussions", icon: "💬" },
  { href: "/teacher/live", label: "Live Classes", icon: "🎥" },
];

export default async function TeacherAttendancePage({ searchParams }: { searchParams: Promise<{ departmentId?: string }> }) {
  const user = await requireRole(["teacher", "head_academics", "super_admin"]);
  const { departmentId = "" } = await searchParams;
  const languageDepartments = await db.select({ id: departments.id, name: departments.name }).from(departments)
    .where(and(eq(departments.isLanguage, true), isNull(departments.deletedAt))).orderBy(asc(departments.name));
  const sessionFilter = user.role === "teacher"
    ? eq(timetableSessions.teacherId, user.id)
    : undefined;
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
      sessionFilter,
      departmentId === "unassigned" ? isNull(classes.departmentId) : departmentId ? eq(classes.departmentId, departmentId) : undefined,
    ))
    .orderBy(timetableSessions.startsAt)
    .limit(30);
  const completed = await db.select({ id: timetableSessions.id, classId: timetableSessions.classId, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
    .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .where(and(isNotNull(timetableSessions.liveEndedAt), sessionFilter, departmentId === "unassigned" ? isNull(classes.departmentId) : departmentId ? eq(classes.departmentId, departmentId) : undefined));
  const classIds: string[] = [...new Set<string>(completed.map((session: { classId: string | null }) => session.classId).filter((id: string | null): id is string => Boolean(id)))];
  const counts: Array<{ classId: string; students: number }> = classIds.length ? await db.select({ classId: enrolments.classId, students: count() }).from(enrolments)
    .where(and(inArray(enrolments.classId, classIds), eq(enrolments.status, "active"))).groupBy(enrolments.classId) : [];
  const countByClass = new Map<string, number>(counts.map((item) => [item.classId, item.students]));
  const completedIds = completed.map((session) => session.id);
  const records = completedIds.length ? await db.select({ sessionId: attendance.sessionId, studentId: attendance.studentId, status: attendance.status, checkInAt: attendance.checkInAt, checkOutAt: attendance.checkOutAt })
    .from(attendance).where(inArray(attendance.sessionId, completedIds)) : [];
  const trend = classAttendanceTrend(completed, records, new Map<string, number>(completed.map((session) => [session.id, session.classId ? countByClass.get(session.classId) ?? 0 : 0])));
  const assignedClasses = await db.select({ id: classes.id, name: classes.name, departmentName: departments.name }).from(classes)
    .leftJoin(departments, eq(classes.departmentId, departments.id))
    .where(and(eq(classes.teacherId, user.id), isNull(classes.deletedAt), departmentId ? eq(classes.departmentId, departmentId) : undefined)).orderBy(asc(departments.name), asc(classes.name));
  const assignedIds = assignedClasses.map((item) => item.id);
  const assignedStudents = assignedIds.length ? await db.select({ classId: enrolments.classId, id: users.id, name: users.displayName, firstName: users.firstName, lastName: users.lastName, registrationNumber: users.registrationNumber, studyMode: users.studyMode })
    .from(enrolments).innerJoin(users, eq(enrolments.studentId, users.id))
    .where(and(inArray(enrolments.classId, assignedIds), eq(enrolments.status, "active"), eq(users.role, "student"), inArray(users.status, ["active", "registered"]), isNull(users.deletedAt)))
    .orderBy(asc(users.displayName)) : [];
  return (
    <PortalShell title="Teacher Portal" nav={nav}>
      <div className="mb-5">
        <h1 className="display-font text-3xl font-bold">Class Attendance</h1>
        <p className="text-sm opacity-65">Start class to record your attendance, monitor student check-ins, and confirm or correct records. The roster never exposes student phone numbers.</p>
      </div>
      <form method="get" className="mb-5 flex flex-wrap gap-2">
        <select name="departmentId" defaultValue={departmentId} className="glass min-w-56 px-3 py-2.5">
          <option value="">All language departments</option>
          <option value="unassigned">Department unassigned</option>
          {languageDepartments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
        <button type="submit" className="glass rounded-xl px-4 py-2.5 font-semibold">Filter class attendance</button>
        {departmentId && <a href={user.role === "teacher" ? "/teacher/attendance" : "/hoc/attendance"} className="glass rounded-xl px-4 py-2.5">Clear</a>}
      </form>
      <AttendanceTrendChart title="Class attendance" months={trend} />
      {user.role === "teacher" && <section className="glass mb-5 overflow-hidden rounded-2xl">
        <div className="border-b border-white/10 p-4"><h2 className="font-semibold">My assigned students</h2><p className="text-sm opacity-65">Students are grouped by your assigned class and show their online or physical study mode and attendance rate.</p></div>
        <div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[680px] text-sm"><thead className="bg-white/5 text-left"><tr><th className="p-3">Student</th><th className="p-3">Registration</th><th className="p-3">Language class</th><th className="p-3">Study mode</th><th className="p-3">Attendance rate</th></tr></thead><tbody>
          {assignedStudents.map((student) => { const classSessions = completed.filter((item) => item.classId === student.classId); const rate = calculateAttendancePercent(classSessions, records, student.id); const schoolClass = assignedClasses.find((item) => item.id === student.classId); return <tr key={student.id + student.classId} className="border-t border-white/10"><td className="p-3 font-semibold">{student.name ?? ([student.firstName, student.lastName].filter(Boolean).join(" ") || "Student")}</td><td className="p-3 font-mono text-xs">{student.registrationNumber ?? "Not assigned"}</td><td className="p-3">{schoolClass?.departmentName ?? "Language"} · {schoolClass?.name ?? "Class"}</td><td className="p-3">{student.studyMode === "online" ? "Online" : student.studyMode === "physical" ? "Physical" : "Not specified"}</td><td className="p-3">{rate}%</td></tr>; })}
          {!assignedStudents.length && <tr><td colSpan={5} className="p-5 text-center opacity-65">No active students are enrolled in your assigned classes yet.</td></tr>}
        </tbody></table></div>
        <ul className="grid gap-2 p-3 sm:hidden">{assignedStudents.map((student) => { const classSessions = completed.filter((item) => item.classId === student.classId); const rate = calculateAttendancePercent(classSessions, records, student.id); const schoolClass = assignedClasses.find((item) => item.id === student.classId); return <li key={`mobile-${student.id}-${student.classId}`} className="min-w-0 rounded-xl border border-white/10 p-3"><h3 className="break-words font-semibold">{student.name ?? ([student.firstName, student.lastName].filter(Boolean).join(" ") || "Student")}</h3><dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs"><dt className="opacity-65">Registration</dt><dd className="break-all">{student.registrationNumber ?? "Not assigned"}</dd><dt className="opacity-65">Class</dt><dd>{schoolClass?.departmentName ?? "Language"} · {schoolClass?.name ?? "Class"}</dd><dt className="opacity-65">Study mode</dt><dd>{student.studyMode === "online" ? "Online" : student.studyMode === "physical" ? "Physical" : "Not specified"}</dd><dt className="opacity-65">Attendance</dt><dd>{rate}%</dd></dl></li>; })}{!assignedStudents.length && <li className="p-3 text-center text-sm opacity-65">No active students are enrolled in your assigned classes yet.</li>}</ul>
      </section>}
      <AttendanceSessionPanel sessions={sessions.map((session) => ({
        ...session,
        className: session.className ? `${session.departmentName ?? "Unassigned"} · ${session.className}` : session.className,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        liveStartedAt: session.liveStartedAt?.toISOString() ?? null,
        liveEndedAt: session.liveEndedAt?.toISOString() ?? null,
        teacherCheckInAt: session.teacherCheckInAt?.toISOString() ?? null,
        teacherCheckOutAt: session.teacherCheckOutAt?.toISOString() ?? null,
      }))} audience="teacher" />
    </PortalShell>
  );
}
