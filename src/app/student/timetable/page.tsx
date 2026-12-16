import { and, asc, eq, gt, gte, inArray } from "drizzle-orm";
import { requireRole } from "@/lib/rbac";
import { db } from "@/db";
import { classes, departments, enrolments, schoolHolidays, timetableSessions } from "@/db/schema";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { formatSchoolDate, formatSchoolTime } from "@/lib/school-time";
import { StudentFeeAccessNotice } from "@/components/student-fee-access-notice";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";

const nav = [
  { href: "/student", label: "Dashboard", icon: "🏠" },
  { href: "/student/ai-tutor", label: "AI Tutor", icon: "🎓" },
  { href: "/student/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/student/fees", label: "Fees", icon: "💰" },
  { href: "/student/attendance", label: "Attendance", icon: "✅" },
];

export const dynamic = "force-dynamic";

export default async function StudentTimetablePage() {
  const user = await requireRole(["student"]);
  const financeAccess = await getStudentFinanceAccess(user.id);
  if (!financeAccess.canLearn) return <PortalShell title="Student Portal" nav={nav}><StudentFeeAccessNotice hasFeeSchedule={financeAccess.balanceByCurrency.length > 0} balances={financeAccess.balanceByCurrency} /></PortalShell>;
  const activeClasses = await db.select({ id: enrolments.classId }).from(enrolments)
    .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active")));
  const classIds = activeClasses.map((item) => item.id).filter((id): id is string => Boolean(id));

  // Fetch class sessions + open department sessions
  const fields = {
      id: timetableSessions.id,
      title: timetableSessions.title,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      room: timetableSessions.room,
      deliveryMode: timetableSessions.deliveryMode,
      className: classes.name,
      departmentName: departments.name,
      flagEmoji: departments.flagEmoji,
      hasMeeting: timetableSessions.meetUrl,
      liveStartedAt: timetableSessions.liveStartedAt,
      liveEndedAt: timetableSessions.liveEndedAt,
      scheduleType: timetableSessions.scheduleType,
      scheduleStartDate: timetableSessions.scheduleStartDate,
      scheduleEndDate: timetableSessions.scheduleEndDate,
      repeatDays: timetableSessions.repeatDays,
    };
  const baseFilter = classIds.length ? and(
        inArray(timetableSessions.classId, classIds),
        gt(timetableSessions.endsAt, new Date()),
        eq(timetableSessions.publicationStatus, "published")
      ) : undefined;
  const [classSessions, milestoneSessions] = classIds.length ? await Promise.all([
    db.select(fields).from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).where(and(baseFilter, eq(timetableSessions.scheduleType, "class"))).orderBy(asc(timetableSessions.startsAt)).limit(300),
    db.select(fields).from(timetableSessions).leftJoin(classes, eq(timetableSessions.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).where(and(baseFilter, inArray(timetableSessions.scheduleType, ["exam", "report_back"]))).orderBy(asc(timetableSessions.startsAt)).limit(30),
  ]) : [[], []];
  const sessions = [...classSessions, ...milestoneSessions].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const holidays = await db.select({ id: schoolHolidays.id, title: schoolHolidays.title, startsOn: schoolHolidays.startsOn, endsOn: schoolHolidays.endsOn, details: schoolHolidays.details }).from(schoolHolidays)
    .where(and(eq(schoolHolidays.status, "approved"), gte(schoolHolidays.startsOn, today))).orderBy(asc(schoolHolidays.startsOn)).limit(50);

  return (
    <PortalShell title="Student Timetable" nav={nav}>
      <h1 className="display-font mb-2 text-3xl font-bold">My Timetable & Live Classes</h1>
      <p className="mb-5 text-sm opacity-70">
        Your approved classes for assigned language levels, with dates, times, and physical or online format.
      </p>

      {holidays.length > 0 && <section className="mb-5"><h2 className="mb-2 text-lg font-semibold">Upcoming school holidays</h2><div className="grid gap-2 sm:grid-cols-2">{holidays.map((holiday) => <article key={holiday.id} className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3"><h3 className="font-semibold">{holiday.title}</h3><p className="text-sm">{holiday.startsOn}{holiday.endsOn && holiday.endsOn !== holiday.startsOn ? ` to ${holiday.endsOn}` : ""}</p>{holiday.details && <p className="mt-1 text-sm opacity-70">{holiday.details}</p>}</article>)}</div></section>}

      <div className="grid gap-3">
        {sessions.length ? (
          sessions.map((session) => {
            const isLive = Boolean(session.liveStartedAt && !session.liveEndedAt);
            return (
              <GlassCard
                key={session.id}
                className={`flex flex-wrap items-center justify-between gap-4 p-5 border transition-all ${
                  isLive
                    ? "border-emerald-500 bg-emerald-950/20 shadow-lg shadow-emerald-500/10"
                    : "border-white/10"
                }`}
              >
                <div>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="rounded border border-white/15 px-2 py-0.5 text-xs font-semibold">{session.scheduleType === "exam" ? "Level exam" : session.scheduleType === "report_back" ? "Report back for next level" : "Class"}</span>
                    {session.departmentName && (
                      <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                        {session.flagEmoji ? `${session.flagEmoji} ` : ""}
                        {session.departmentName}
                      </span>
                    )}
                    {isLive && (
                      <span className="flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                        LIVE NOW ON GOOGLE MEET
                      </span>
                    )}
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${session.deliveryMode === "online" ? "bg-blue-500/15 text-blue-700" : "bg-amber-500/15 text-amber-800"}`}>{session.deliveryMode === "online" ? "Online" : "Physical"}</span>
                  </div>
                  <h2 className="font-semibold text-lg">{session.title}</h2>
                  <p className="text-sm opacity-70">
                  {session.className ?? "Open Language Session"} ·{" "}
                    {formatSchoolDate(session.startsAt)} · {formatSchoolTime(session.startsAt)} to {formatSchoolTime(session.endsAt)}
                    {session.room ? ` · ${session.room}` : ""}
                  </p>
                  {session.scheduleType === "class" && session.scheduleStartDate && session.scheduleEndDate && <p className="mt-1 text-xs opacity-70">Level period: {session.scheduleStartDate} to {session.scheduleEndDate} · repeats {session.repeatDays.map((day) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day]).join(", ")} · two hours</p>}
                </div>
                <div>
                  {session.deliveryMode === "online" && session.hasMeeting ? (
                    <a
                      href={`/api/portal/sessions/${session.id}/join`}
                      className={`rounded-xl px-5 py-2.5 font-bold text-sm shadow flex items-center gap-2 transition-all ${
                        isLive
                          ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:scale-105"
                          : "bg-blue-600 text-white hover:bg-blue-500"
                      }`}
                    >
                      <span>🎥</span>
                      <span>{isLive ? "Join Live Class" : "Join Class"}</span>
                    </a>
                  ) : session.deliveryMode === "physical" ? <span className="text-sm opacity-70">Attend in person</span> : <span className="text-sm opacity-60">Online meeting link not yet available</span>}
                </div>
              </GlassCard>
            );
          })
        ) : (
          <GlassCard className="p-8 text-center text-sm opacity-70">
            No upcoming sessions scheduled for your active classes yet. Check back soon!
          </GlassCard>
        )}
      </div>
    </PortalShell>
  );
}
