import { asc, desc, eq, isNull } from "drizzle-orm";
import { AdminSessionCreate } from "@/components/admin-session-create";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { TimetableManagement, type ManagedSession } from "@/components/timetable-management";
import { db } from "@/db";
import { classes, departments, timetableSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [{ href: "/admin", label: "Dashboard", icon: "🏠" }, { href: "/admin/timetable", label: "Timetable", icon: "🗓️" }, { href: "/admin/academic", label: "Academic", icon: "🎓" }, { href: "/admin/activity", label: "All activities", icon: "📈" }];

export default async function AdminTimetablePage() {
  await requireRole(["admin", "super_admin"]);
  const [classesRows, languageRows, sessionRows] = await Promise.all([
    db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId, teacherName: users.displayName })
      .from(classes).leftJoin(users, eq(classes.teacherId, users.id)).where(isNull(classes.deletedAt)).orderBy(asc(classes.name)),
    db.select({ id: departments.id, name: departments.name, code: departments.code, flagEmoji: departments.flagEmoji }).from(departments).where(eq(departments.isLanguage, true)).orderBy(asc(departments.name)),
    db.select({ id: timetableSessions.id, title: timetableSessions.title, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt, room: timetableSessions.room, meetUrl: timetableSessions.meetUrl, deliveryMode: timetableSessions.deliveryMode, classId: timetableSessions.classId, publicationStatus: timetableSessions.publicationStatus, className: classes.name, teacherName: users.displayName })
      .from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(users, eq(timetableSessions.teacherId, users.id)).orderBy(desc(timetableSessions.startsAt)).limit(300),
  ]);
  const validClasses = classesRows.filter((item) => item.teacherName);
  const sessions: ManagedSession[] = sessionRows.map((item) => ({ ...item, startsAt: item.startsAt.toISOString(), endsAt: item.endsAt.toISOString(), classId: item.classId ?? null, room: item.room ?? null, meetUrl: item.meetUrl ?? null, className: item.className ?? null, teacherName: item.teacherName ?? null }));
  return <PortalShell title="School timetable" nav={nav}>
    <h1 className="display-font mb-2 text-3xl font-bold">School timetable</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Create and manage class schedules. Every published entry belongs to a class and its assigned teacher. Publishing shows it on the public timetable and to that class’s students and teacher.</p>
    <GlassCard className="mb-5 p-5" strong><h2 className="mb-3 font-semibold">Create timetable entry</h2><AdminSessionCreate departments={languageRows} classes={validClasses} /></GlassCard>
    <GlassCard className="p-5" strong><h2 className="mb-1 font-semibold">Edit, publish or remove timetables</h2><p className="mb-4 text-sm opacity-70">Changes require confirmation. Deleting a session with attendance hides it from the website and portals while retaining the attendance record.</p><TimetableManagement sessions={sessions} classes={validClasses.map(({ id, name, teacherName }) => ({ id, name, teacherName }))} /></GlassCard>
  </PortalShell>;
}
