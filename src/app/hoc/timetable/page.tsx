import Link from "next/link";
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import { AdminSessionCreate } from "@/components/admin-session-create";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { TimetableManagement, type ManagedSession } from "@/components/timetable-management";
import { db } from "@/db";
import { classes, departments, schoolHolidays, timetableSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [
  { href: "/hoc", label: "Dashboard", icon: "🏠" },
  { href: "/hoc/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/hoc/timetable-approvals", label: "Teacher requests", icon: "⏳" },
  { href: "/hoc/live-classes", label: "Live classes", icon: "🎥" },
];

export default async function HocTimetablePage() {
  await requireRole(["head_academics", "admin", "super_admin"]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [languageRows, classRows, sessionRows, holidays] = await Promise.all([
    db.select({ id: departments.id, name: departments.name, code: departments.code, flagEmoji: departments.flagEmoji }).from(departments).where(eq(departments.isLanguage, true)).orderBy(asc(departments.name)),
    db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId, teacherName: users.displayName }).from(classes).leftJoin(users, eq(classes.teacherId, users.id)).where(isNull(classes.deletedAt)).orderBy(asc(classes.name)),
    db.select({ id: timetableSessions.id, title: timetableSessions.title, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, room: timetableSessions.room, meetUrl: timetableSessions.meetUrl, deliveryMode: timetableSessions.deliveryMode, classId: timetableSessions.classId, publicationStatus: timetableSessions.publicationStatus, scheduleType: timetableSessions.scheduleType, scheduleStartDate: timetableSessions.scheduleStartDate, scheduleEndDate: timetableSessions.scheduleEndDate, repeatDays: timetableSessions.repeatDays, className: classes.name, teacherName: users.displayName })
      .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id)).orderBy(desc(timetableSessions.startsAt)).limit(300),
    db.select({ id: schoolHolidays.id, title: schoolHolidays.title, startsOn: schoolHolidays.startsOn, endsOn: schoolHolidays.endsOn }).from(schoolHolidays).where(and(eq(schoolHolidays.status, "approved"), gte(schoolHolidays.startsOn, today))).orderBy(asc(schoolHolidays.startsOn)).limit(50),
  ]);
  const assignedClasses = classRows.filter((item) => item.teacherName);
  const sessions: ManagedSession[] = sessionRows.map((item) => ({ ...item, startsAt: item.startsAt.toISOString(), endsAt: item.endsAt.toISOString(), classId: item.classId ?? null, room: item.room ?? null, meetUrl: item.meetUrl ?? null, className: item.className ?? null, teacherName: item.teacherName ?? null, scheduleStartDate: item.scheduleStartDate ?? null, scheduleEndDate: item.scheduleEndDate ?? null }));
  return <PortalShell title="Academic timetable" nav={nav}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="display-font text-3xl font-bold">Academic timetable</h1><p className="text-sm opacity-70">Schedule, approve, update, and remove class timetables.</p></div><Link href="/hoc/timetable-approvals" className="btn-glass rounded-xl px-4 py-2 font-semibold">Review teacher submissions</Link></div>
    {holidays.length > 0 && <GlassCard className="mb-5 p-4"><h2 className="mb-2 font-semibold">Upcoming approved school holidays</h2><ul className="grid gap-2 sm:grid-cols-2">{holidays.map((holiday) => <li key={holiday.id} className="rounded-xl border border-amber-500/30 p-3"><strong>{holiday.title}</strong><div className="text-sm">{holiday.startsOn}{holiday.endsOn && holiday.endsOn !== holiday.startsOn ? ` to ${holiday.endsOn}` : ""}</div></li>)}</ul></GlassCard>}
    <GlassCard className="mb-5 p-5" strong><h2 className="mb-2 font-semibold">Create and publish a class timetable</h2><p className="mb-4 text-sm opacity-70">Choose a dedicated class. Its assigned teacher is filled automatically. Confirm publication to show the timetable only in that class’s student and teacher portals.</p><AdminSessionCreate departments={languageRows} classes={assignedClasses} /></GlassCard>
    <GlassCard className="p-5" strong><h2 className="mb-1 font-semibold">Manage class timetables</h2><p className="mb-4 text-sm opacity-70">Published schedules appear only to their assigned class and teacher. Removing a schedule with attendance preserves the record but hides it from those class portals.</p><TimetableManagement sessions={sessions} classes={assignedClasses.map(({ id, name, teacherName }) => ({ id, name, teacherName }))} /></GlassCard>
  </PortalShell>;
}
