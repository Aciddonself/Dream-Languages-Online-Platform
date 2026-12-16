import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import Link from "next/link";
import { AdminSessionCreate } from "@/components/admin-session-create";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { TimetableManagement, type ManagedSession } from "@/components/timetable-management";
import { db } from "@/db";
import { classes, departments, schoolHolidays, timetableSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [{ href: "/admin", label: "Dashboard", icon: "🏠" }, { href: "/admin/timetable", label: "Timetable", icon: "🗓️" }, { href: "/admin/academic", label: "Academic", icon: "🎓" }, { href: "/admin/activity", label: "All activities", icon: "📈" }];

export default async function AdminTimetablePage() {
  await requireRole(["admin", "super_admin"]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [classesRows, languageRows, sessionRows, holidays] = await Promise.all([
    db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId, teacherName: users.displayName })
      .from(classes).leftJoin(users, eq(classes.teacherId, users.id)).where(isNull(classes.deletedAt)).orderBy(asc(classes.name)),
    db.select({ id: departments.id, name: departments.name, code: departments.code, flagEmoji: departments.flagEmoji }).from(departments).where(eq(departments.isLanguage, true)).orderBy(asc(departments.name)),
    db.select({ id: timetableSessions.id, scheduleGroupId: timetableSessions.scheduleGroupId, title: timetableSessions.title, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, room: timetableSessions.room, meetUrl: timetableSessions.meetUrl, deliveryMode: timetableSessions.deliveryMode, classId: timetableSessions.classId, publicationStatus: timetableSessions.publicationStatus, scheduleType: timetableSessions.scheduleType, scheduleStartDate: timetableSessions.scheduleStartDate, scheduleEndDate: timetableSessions.scheduleEndDate, repeatDays: timetableSessions.repeatDays, className: classes.name, teacherName: users.displayName })
      .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id)).orderBy(desc(timetableSessions.startsAt)).limit(1000),
    db.select({ id: schoolHolidays.id, title: schoolHolidays.title, startsOn: schoolHolidays.startsOn, endsOn: schoolHolidays.endsOn }).from(schoolHolidays).where(and(eq(schoolHolidays.status, "approved"), gte(schoolHolidays.startsOn, today))).orderBy(asc(schoolHolidays.startsOn)).limit(50),
  ]);
  const validClasses = classesRows.filter((item) => item.teacherName);
  const sessions: ManagedSession[] = sessionRows.map((item) => ({ ...item, startsAt: item.startsAt.toISOString(), endsAt: item.endsAt.toISOString(), classId: item.classId ?? null, room: item.room ?? null, meetUrl: item.meetUrl ?? null, className: item.className ?? null, teacherName: item.teacherName ?? null, scheduleStartDate: item.scheduleStartDate ?? null, scheduleEndDate: item.scheduleEndDate ?? null }));
  return <PortalShell title="School timetable" nav={nav}>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><h1 className="display-font text-3xl font-bold">School timetable</h1><Link href="/admin/cms" className="btn-glass rounded-xl px-4 py-2 font-semibold">Manage public website timetable</Link></div>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Create and manage class schedules. Every entry belongs to a dedicated class and its assigned teacher. Publishing shows it only in that class’s student and teacher portals. Manage public website timetable entries separately in Website CMS.</p>
    {holidays.length > 0 && <GlassCard className="mb-5 p-4"><h2 className="mb-2 font-semibold">Upcoming approved school holidays</h2><ul className="grid gap-2 sm:grid-cols-2">{holidays.map((holiday) => <li key={holiday.id} className="rounded-xl border border-amber-500/30 p-3"><strong>{holiday.title}</strong><div className="text-sm">{holiday.startsOn}{holiday.endsOn && holiday.endsOn !== holiday.startsOn ? ` to ${holiday.endsOn}` : ""}</div></li>)}</ul></GlassCard>}
    <GlassCard className="mb-5 p-5" strong><h2 className="mb-3 font-semibold">Create timetable entry</h2><AdminSessionCreate departments={languageRows} classes={validClasses} /></GlassCard>
    <GlassCard className="p-5" strong><h2 className="mb-1 font-semibold">Edit, publish or remove class timetables</h2><p className="mb-4 text-sm opacity-70">Changes require confirmation. Deleting a session with attendance hides it from the assigned class portals while retaining the attendance record.</p><TimetableManagement sessions={sessions} classes={validClasses.map(({ id, name, teacherName }) => ({ id, name, teacherName }))} /></GlassCard>
  </PortalShell>;
}
