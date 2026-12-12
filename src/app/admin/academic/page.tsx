import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminSessionCreate } from "@/components/admin-session-create";
import { GoogleCalendarIntegration } from "@/components/google-calendar-integration";
import { db } from "@/db";
import { classes, departments, timetableSessions, users } from "@/db/schema";
import { asc, desc, eq, isNull } from "drizzle-orm";
import { googleCalendarConnectionStatus, googleCalendarIsConfigured } from "@/lib/google-calendar";
import Link from "next/link";

const nav = [{ href: "/admin", label: "Dashboard", icon: "🏠" }, { href: "/admin/timetable", label: "Timetable", icon: "🗓️" }, { href: "/admin/academic", label: "Academic", icon: "🎓" }];

export default async function AdminAcademic() {
  await requireRole(["super_admin"]);
  const [schoolClasses, sessions, googleStatus] = await Promise.all([
    db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId, teacherName: users.displayName }).from(classes).leftJoin(users, eq(classes.teacherId, users.id)).where(isNull(classes.deletedAt)).orderBy(classes.name),
    db.select().from(timetableSessions).orderBy(desc(timetableSessions.startsAt)).limit(50),
    googleCalendarConnectionStatus(),
  ]);
  const languages = await db.select({ id: departments.id, name: departments.name, code: departments.code, flagEmoji: departments.flagEmoji }).from(departments).where(eq(departments.isLanguage, true)).orderBy(asc(departments.name));
  return (
    <PortalShell title="Academic Structure" nav={nav}>
      <h1 className="display-font text-2xl font-bold mb-4">Academic Structure</h1>
      <div className="grid gap-4">
        <GlassCard id="report-cards" className="p-5" strong>
          <h2 className="mb-2 font-semibold">DLA report card template</h2>
          <p className="mb-3 text-sm opacity-70">Student report cards are generated from computed, published assessment results. The student name, language class, scores, grades, and saved DLA digital stamp are added when the student downloads the report from their portal.</p>
          <Link href="/admin/users?role=student#official-documents" className="btn-glass inline-flex px-4 py-2 font-semibold">Manage student stamps</Link>
        </GlassCard>
        <GoogleCalendarIntegration initialStatus={{ ...googleStatus, configured: googleCalendarIsConfigured() }} />
        <GlassCard className="p-6" strong>
          <h2 className="font-semibold mb-2">Schedule a class or online lesson</h2>
          <p className="text-sm opacity-70 mb-4">Add the Google Meet link created for the session so enrolled students can join from their portal.</p>
          <AdminSessionCreate departments={languages} classes={schoolClasses} />
        </GlassCard>
        <GlassCard className="p-6" strong>
          <h2 className="font-semibold mb-3">Scheduled sessions</h2>
          {sessions.length ? (
            <ul className="divide-y divide-[var(--border-strong)]">
              {sessions.map((session: { id: string; title: string; startsAt: Date | string; endsAt: Date | string; meetUrl?: string | null }) => (
                <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="font-medium">{session.title}</div>
                    <div className="text-sm opacity-65">{new Date(session.startsAt).toLocaleString()} to {new Date(session.endsAt).toLocaleString()}</div>
                  </div>
                  {session.meetUrl ? (
                    <a className="text-sm font-semibold text-[var(--brand-secondary-soft)] underline-offset-4 hover:underline" href={session.meetUrl}>Open Google Meet</a>
                  ) : <span className="text-sm opacity-60">No Meet link added</span>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm opacity-70">No class sessions have been scheduled yet.</p>}
        </GlassCard>
        <GlassCard className="p-6">
          <h2 className="font-semibold mb-2">Academic structure</h2>
          <p className="opacity-70">Manage departments, programmes, levels, terms, classes, and the timetable using the school records above.</p>
        </GlassCard>
      </div>
    </PortalShell>
  );
}

