import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard, GlassButton, Badge } from "@/components/ui/glass";
import { formatSchoolScheduleDateTime, formatSchoolDate } from "@/lib/school-time";
import { StudentIdCard } from "@/components/id-card";
import { ProfilePhotoControl } from "@/components/profile-photo-control";
import { AttendanceRing } from "@/components/attendance-ring";
import { AttendanceTrendChart, type AttendanceMonth } from "@/components/attendance-trend-chart";
import { StudentFeeAccessNotice } from "@/components/student-fee-access-notice";
import { db } from "@/db";
import {
  assignments,
  attendance,
  announcements,
  classes,
  departments,
  enrolments,
  feeSchedules,
  holds,
  levels,
  notifications,
  exams,
  timetableSessions,
} from "@/db/schema";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { calculateAttendancePercent } from "@/lib/attendance";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";
import { WeeklyClassTimetable, type WeeklyClass } from "@/components/weekly-class-timetable";
import Link from "next/link";

const nav = [
  { href: "/student", label: "Dashboard", icon: "🏠" },
  { href: "/student/assignments", label: "Assignments", icon: "🗂️" },
  { href: "/student/ai-tutor", label: "AI Tutor", icon: "🎓" },
  { href: "/student/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/student/fees", label: "Fees", icon: "💰" },
  { href: "/student/documents", label: "Documents", icon: "📑" },
  { href: "/student/attendance", label: "Attendance", icon: "✅" },
  { href: "/student/exams", label: "Exams", icon: "📝" },
  { href: "/student/results", label: "Results", icon: "📊" },
  { href: "/student/requests", label: "Requests", icon: "📨" },
  { href: "/student/materials", label: "Materials", icon: "📄" },
  { href: "/student/recordings", label: "Recorded classes", icon: "🎬" },
  { href: "/student/community", label: "Community", icon: "💬" },
  { href: "/student/reviews", label: "Share a Review", icon: "⭐" },
];

export default async function StudentDashboard() {
  const user = await requireRole(["student", "super_admin"]);
  const greetingName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.displayName || "there";
  const financeAccess = user.role === "student"
    ? await getStudentFinanceAccess(user.id)
    : { canLearn: true, feesComplete: true, override: null, balanceByCurrency: [] };
  const studentEnrollments = await db
    .select({
      classId: classes.id,
      className: classes.name,
      departmentId: departments.id,
      departmentName: departments.name,
      levelName: levels.name,
    })
    .from(enrolments)
    .innerJoin(classes, eq(enrolments.classId, classes.id))
    .leftJoin(departments, eq(classes.departmentId, departments.id))
    .leftJoin(levels, eq(classes.levelId, levels.id))
    .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active"), isNull(classes.deletedAt)))
    .orderBy(asc(enrolments.enrolledAt), asc(enrolments.id));
  const enrollment = studentEnrollments[0];
  const enrolledClassIds: string[] = Array.from(new Set<string>(studentEnrollments.map((item) => item.classId)));
  const enrolledLanguageIds: string[] = Array.from(new Set<string>(studentEnrollments.map((item) => item.departmentId).filter((id): id is string => Boolean(id))));
  const announcementFilters = [
    ...(studentEnrollments.length ? [eq(announcements.audience, "all"), eq(announcements.audience, "students")] : []),
    ...(enrolledClassIds.length ? [and(eq(announcements.audience, "class"), inArray(announcements.classId, enrolledClassIds))] : []),
    ...(enrolledLanguageIds.length ? [and(eq(announcements.audience, "language"), inArray(announcements.departmentId, enrolledLanguageIds))] : []),
  ];

  const [attendanceSummary, feeRows, activeHold, assignmentSummary, announcementRows, completedAttendanceSessions, portalNotifications, upcomingExams] = await Promise.all([
    db.select({ total: count() }).from(attendance).where(eq(attendance.studentId, user.id)),
    db.select({ currency: feeSchedules.currency, amount: feeSchedules.amount, paid: feeSchedules.paid, dueDate: feeSchedules.dueDate })
      .from(feeSchedules).where(eq(feeSchedules.studentId, user.id)).orderBy(asc(feeSchedules.dueDate)),
    db
      .select({ id: holds.id })
      .from(holds)
      .where(and(eq(holds.studentId, user.id), eq(holds.status, "active")))
      .limit(1),
    enrollment
      ? db
          .select({ total: count() })
          .from(assignments)
          .where(and(eq(assignments.classId, enrollment.classId), gt(assignments.dueAt, new Date())))
      : Promise.resolve([{ total: 0 }]),
    announcementFilters.length
      ? db.select().from(announcements).where(or(...announcementFilters)).orderBy(desc(announcements.publishedAt)).limit(8)
      : Promise.resolve([]),
    enrolledClassIds.length
      ? db.select({
          id: timetableSessions.id,
          startsAt: timetableSessions.startsAt,
          endsAt: timetableSessions.endsAt,
          classId: timetableSessions.classId,
        }).from(timetableSessions).where(and(
          inArray(timetableSessions.classId, enrolledClassIds),
          isNotNull(timetableSessions.liveEndedAt),
        ))
      : Promise.resolve([]),
    db.select({
      id: notifications.id,
      title: notifications.title,
      body: notifications.body,
      createdAt: notifications.createdAt,
    }).from(notifications).where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt)).limit(8),
    enrolledClassIds.length
      ? db.select({ id: exams.id, title: exams.title, assessmentType: exams.assessmentType, startsAt: exams.startsAt, endsAt: exams.endsAt, className: classes.name })
        .from(exams).leftJoin(classes, eq(exams.classId, classes.id))
        .where(and(inArray(exams.classId, enrolledClassIds), eq(exams.published, true), isNotNull(exams.startsAt), isNotNull(exams.endsAt), gt(exams.endsAt, new Date())))
        .orderBy(asc(exams.startsAt)).limit(12)
      : Promise.resolve([]),
  ]);

  const completedSessionIds = completedAttendanceSessions.map((session) => session.id);
  const attendanceHistory = completedSessionIds.length
    ? await db.select({
        sessionId: attendance.sessionId,
        studentId: attendance.studentId,
        status: attendance.status,
        checkInAt: attendance.checkInAt,
        checkOutAt: attendance.checkOutAt,
      }).from(attendance).where(and(
        eq(attendance.studentId, user.id),
        inArray(attendance.sessionId, completedSessionIds),
      ))
    : [];
  const attendanceRate = calculateAttendancePercent(completedAttendanceSessions, attendanceHistory, user.id);
  const attendanceMonths: AttendanceMonth[] = Array.from({ length: 6 }, (_, index) => {
    const monthDate = new Date();
    monthDate.setDate(1);
    monthDate.setHours(0, 0, 0, 0);
    monthDate.setMonth(monthDate.getMonth() - (5 - index));
    const monthSessions = completedAttendanceSessions.filter((session) => session.startsAt.getFullYear() === monthDate.getFullYear() && session.startsAt.getMonth() === monthDate.getMonth());
    const monthSessionIds = new Set(monthSessions.map((session) => session.id));
    return {
      month: new Intl.DateTimeFormat("en-UG", { month: "short", timeZone: "Africa/Kampala" }).format(monthDate),
      sessions: monthSessions.length,
      percent: calculateAttendancePercent(monthSessions, attendanceHistory.filter((record) => monthSessionIds.has(record.sessionId ?? "")), user.id),
    };
  });

  // Check for currently active Live Class (Google Meet in session)
  const [activeLiveSession] = await db
    .select({
      id: timetableSessions.id,
      title: timetableSessions.title,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      meetUrl: timetableSessions.meetUrl,
      room: timetableSessions.room,
      liveStartedAt: timetableSessions.liveStartedAt,
    })
    .from(timetableSessions)
    .where(and(
      enrollment ? eq(timetableSessions.classId, enrollment.classId) : sql`false`,
      isNotNull(timetableSessions.liveStartedAt),
      isNull(timetableSessions.liveEndedAt),
      eq(timetableSessions.publicationStatus, "published"),
      gt(timetableSessions.endsAt, new Date())
    ))
    .limit(1);

  // Upcoming scheduled sessions
  const upcomingSessions = await db
    .select({
      id: timetableSessions.id,
      title: timetableSessions.title,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      meetUrl: timetableSessions.meetUrl,
      room: timetableSessions.room,
      deliveryMode: timetableSessions.deliveryMode,
      scheduleType: timetableSessions.scheduleType,
      liveStartedAt: timetableSessions.liveStartedAt,
      liveEndedAt: timetableSessions.liveEndedAt,
      className: classes.name,
    })
    .from(timetableSessions)
    .leftJoin(classes, eq(timetableSessions.classId, classes.id))
    .where(and(
      enrolledClassIds.length ? inArray(timetableSessions.classId, enrolledClassIds) : sql`false`,
      gt(timetableSessions.startsAt, new Date()),
      sql`${timetableSessions.startsAt} <= ${new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)}`,
      eq(timetableSessions.publicationStatus, "published"),
      isNull(timetableSessions.liveEndedAt)
    ))
    .orderBy(timetableSessions.startsAt)
    .limit(100);

  const feeSummary: Array<{ currency: string; amount: number; paid: number; balance: number }> = Array.from(new Set<string>(feeRows.map((fee) => fee.currency))).map((currency) => {
    const rows = feeRows.filter((fee) => fee.currency === currency);
    return {
      currency,
      amount: rows.reduce((sum, fee) => sum + fee.amount, 0),
      paid: rows.reduce((sum, fee) => sum + fee.paid, 0),
      balance: rows.reduce((sum, fee) => sum + Math.max(0, fee.amount - fee.paid), 0),
    };
  });
  const hasFeeBalance = feeSummary.some((item) => item.balance > 0);
  const feeBalanceLabel = feeSummary.map((item) => `${item.currency} ${item.balance.toLocaleString()}`).join(" · ") || "No fee schedule";
  const nextFeeDue = feeRows.filter((fee) => fee.amount > fee.paid && fee.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
  const registrationNumber = user.registrationNumber ?? "Not assigned";

  return (
    <PortalShell title="Student Portal" nav={nav}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="display-font text-3xl font-bold">Welcome, <span className="portal-greeting-name">{greetingName}</span></h1>
          <p className="text-sm opacity-60">Here&apos;s your learning overview.</p>
        </div>
      </div>
      {!financeAccess.canLearn && <div className="mb-6"><StudentFeeAccessNotice hasFeeSchedule={financeAccess.balanceByCurrency.length > 0} balances={financeAccess.balanceByCurrency} /></div>}

      {/* Prominent Active Google Meet Live Class Notification */}
      {financeAccess.canLearn && activeLiveSession && (
        <div className="mb-6 rounded-2xl border-2 border-emerald-500 bg-gradient-to-r from-emerald-950/40 via-blue-950/30 to-slate-900/40 p-5 shadow-xl shadow-emerald-500/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500 text-black text-2xl font-bold shadow animate-pulse">
              🎥
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-black uppercase tracking-wider animate-ping">
                  LIVE NOW
                </span>
                <span className="text-xs font-semibold text-emerald-400">
                  Interactive Class In Session on Google Meet
                </span>
              </div>
              <h3 className="text-lg font-bold text-white mt-0.5">{activeLiveSession.title}</h3>
              <p className="text-xs opacity-75">
                Class is live now · Scheduled {formatSchoolScheduleDateTime(activeLiveSession.startsAt)} – {formatSchoolScheduleDateTime(activeLiveSession.endsAt)}. Click to join your teacher and classmates.
              </p>
            </div>
          </div>
          {activeLiveSession.meetUrl && (
            <a
              href={`/api/portal/sessions/${activeLiveSession.id}/join`}
              className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-3 font-bold text-white shadow-lg hover:opacity-95 hover:scale-105 transition-all flex items-center gap-2 text-sm"
            >
              <span>🔴 Join Google Meet Class</span>
              <span>→</span>
            </a>
          )}
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <GlassCard className="p-5">
          <div className="mb-3 text-xs font-semibold uppercase opacity-60">Attendance</div>
          <div className="flex items-center gap-3">
            <AttendanceRing percentage={attendanceRate} hasSessions={completedAttendanceSessions.length > 0} />
            <div>
              <div className="text-sm font-semibold">{attendanceSummary[0]?.total ?? 0} records</div>
              <Link href="/student/attendance" className="mt-1 inline-block text-xs font-semibold text-[var(--brand-primary)] hover:underline">
                View attendance
              </Link>
            </div>
          </div>
        </GlassCard>
        {feeSummary.length ? feeSummary.map((fee) => <GlassCard className="p-5" key={fee.currency}>
          <div className="text-xs font-semibold opacity-60 uppercase">Fees paid · {fee.currency}</div>
          <div className="mt-1 text-xl font-bold">{fee.currency} {fee.paid.toLocaleString()}</div>
          <div className="mt-2 text-xs opacity-70">Balance: {fee.currency} {fee.balance.toLocaleString()}</div>
        </GlassCard>) : <GlassCard className="p-5"><div className="text-xs font-semibold opacity-60 uppercase">Fees paid</div><div className="mt-2 text-base font-bold">No payment schedule</div></GlassCard>}
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Fees due</div>
          <div className="mt-1 text-base font-bold">{feeBalanceLabel}</div>
          <div className="mt-2 text-xs opacity-70">{nextFeeDue?.dueDate ? `Payment due ${formatSchoolDate(nextFeeDue.dueDate)}` : hasFeeBalance ? "Due date not set" : "No payment due"}</div>
          <Badge tone={activeHold.length ? "warning" : "success"} className="mt-2">{activeHold.length ? "ON HOLD" : hasFeeBalance ? "BALANCE DUE" : "CLEAR"}</Badge>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Assignments Due</div>
          <div className="text-3xl font-bold text-[var(--brand-primary)] mt-1">{assignmentSummary[0]?.total ?? 0}</div>
          <div className="text-xs opacity-60 mt-1">Upcoming assignments</div>
        </GlassCard>
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Level Progress</div>
          <div className="text-xl font-bold text-[var(--brand-accent)] mt-1">{enrollment?.levelName ?? "Not assigned"}</div>
        </GlassCard>
      </div>

      <AttendanceTrendChart title="Attendance over the last six months" months={attendanceMonths} />

      <div className="grid md:grid-cols-3 gap-4 mb-6">
        {financeAccess.canLearn ? <GlassCard className="p-5 md:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold">Next Scheduled Class</div>
            <Link href="/student/timetable" className="text-xs text-indigo-400 underline hover:text-indigo-300">
              Full Timetable
            </Link>
          </div>
          <div className="glass p-4 flex items-center justify-between">
            <div>
              <div className="font-semibold">{upcomingSessions[0]?.title ?? enrollment?.className ?? "No class assigned"}</div>
              <div className="text-sm opacity-60">
                {upcomingSessions[0]
                  ? `${formatSchoolScheduleDateTime(upcomingSessions[0].startsAt)} – ${formatSchoolScheduleDateTime(upcomingSessions[0].endsAt)}${upcomingSessions[0].room ? ` · ${upcomingSessions[0].room}` : ""}`
                  : "No upcoming session scheduled"}
              </div>
            </div>
            {upcomingSessions[0]?.meetUrl ? (
              <a
                className="btn-glass btn-glass-primary px-4 py-2 rounded-xl font-semibold flex items-center gap-1.5"
                href={`/api/portal/sessions/${upcomingSessions[0].id}/join`}
              >
                <span>🎥 Join Meet</span>
              </a>
            ) : (
              <GlassButton disabled>Join Class</GlassButton>
            )}
          </div>
          <div className="mt-4">
            <div className="text-sm font-semibold mb-2">Upcoming Sessions</div>
            <ul className="space-y-2 text-sm">
              {upcomingSessions.length ? upcomingSessions.map((session) => (
                <li key={session.id} className="glass flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>{formatSchoolScheduleDateTime(session.startsAt)} – {formatSchoolScheduleDateTime(session.endsAt)} · {session.title}</span>
                  {session.meetUrl && (
                    <a
                      className="font-semibold text-emerald-400 underline hover:text-emerald-300"
                      href={`/api/portal/sessions/${session.id}/join`}
                    >
                      Join Class ↗
                    </a>
                  )}
                </li>
              )) : <li className="glass px-3 py-2">No upcoming sessions.</li>}
            </ul>
          </div>
        </GlassCard> : <GlassCard className="p-5 md:col-span-2"><div className="font-semibold">Class schedule</div><p className="mt-2 text-sm opacity-70">Your timetable and live classes open after fees are cleared or an administrator records an exception.</p></GlassCard>}
      </div>

      <WeeklyClassTimetable sessions={upcomingSessions.map((session): WeeklyClass => ({
        id: session.id,
        title: session.title,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        deliveryMode: session.deliveryMode as "online" | "physical",
        room: session.room,
        meetUrl: session.meetUrl,
        className: session.className,
        scheduleType: session.scheduleType,
        publicationStatus: "published",
      }))} href="/student/timetable" />

      <GlassCard className="mb-6 mt-4 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Upcoming exams, tests and assessments</h2>
          <Link href="/student/exams" className="text-sm font-semibold underline">Open assessments</Link>
        </div>
        {upcomingExams.length ? <ul className="space-y-2 text-sm">{upcomingExams.map((assessment) => (
          <li className="glass flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-3" key={assessment.id}>
            <div><div className="font-semibold">{assessment.title}</div><div className="text-xs opacity-65">{assessment.className ?? enrollment?.className ?? "Assigned class"} · {assessment.assessmentType.replaceAll("_", " ")}</div></div>
            <div className="text-right text-xs"><div>Starts {assessment.startsAt ? formatSchoolScheduleDateTime(assessment.startsAt) : "Not scheduled"}</div><div>Ends {assessment.endsAt ? formatSchoolScheduleDateTime(assessment.endsAt) : "Not scheduled"}</div></div>
          </li>
        ))}</ul> : <p className="text-sm opacity-65">No upcoming tests or exams have been scheduled for your classes.</p>}
      </GlassCard>

      <GlassCard className="p-6">
        <div className="font-semibold mb-3">Announcements</div>
        <ul className="space-y-2 text-sm">
          {announcementRows.length ? announcementRows.map((announcement) => (
            <li className="glass px-3 py-2" key={announcement.id}>
              <div className="font-semibold">{announcement.title}</div>
              <div className="mt-1 opacity-75">{announcement.body}</div>
              <div className="mt-1 text-xs opacity-50">{announcement.publishedAt.toLocaleString()}</div>
            </li>
          )) : <li className="glass px-3 py-2 opacity-70">There are no new announcements.</li>}
        </ul>
      </GlassCard>
      <GlassCard className="mt-4 p-6">
        <div className="font-semibold mb-3">Portal notifications</div>
        <ul className="space-y-2 text-sm">
          {portalNotifications.length ? portalNotifications.map((notification) => (
            <li className="glass px-3 py-2" key={notification.id}>
              <div className="font-semibold">{notification.title}</div>
              {notification.body && <div className="mt-1 opacity-75">{notification.body}</div>}
              <div className="mt-1 text-xs opacity-50">{notification.createdAt.toLocaleString()}</div>
            </li>
          )) : <li className="glass px-3 py-2 opacity-70">You have no new portal notifications.</li>}
        </ul>
      </GlassCard>

      <GlassCard className="mt-6 flex flex-wrap items-center justify-between gap-4 p-5" strong>
        <div className="min-w-0">
          <div className="mb-3 font-semibold">Student identity card</div>
          <StudentIdCard
            name={user.displayName ?? greetingName}
            registrationNumber={registrationNumber}
            department={enrollment?.departmentName ?? "Pending placement"}
            level={enrollment?.levelName ?? "Not assigned"}
            photoUrl={user.avatarUrl ? `${user.avatarUrl}?v=${user.updatedAt.getTime()}` : undefined}
          />
        </div>
        <div className="grid gap-3">
          <ProfilePhotoControl />
          {user.avatarStorageKey && user.documentStampedAt ? (
            <Link href="/api/portal/documents/id" className="btn-glass btn-glass-primary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold">Download printable student ID</Link>
          ) : <p className="max-w-sm text-xs text-[var(--warning)]">Upload a passport photo and ask an administrator or the Head of Academics to stamp your ID.</p>}
        </div>
      </GlassCard>
    </PortalShell>
  );
}
