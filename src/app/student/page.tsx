import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard, GlassButton, Badge } from "@/components/ui/glass";
import { formatSchoolDateTime } from "@/lib/school-time";
import { StudentIdCard } from "@/components/id-card";
import { ProfilePhotoControl } from "@/components/profile-photo-control";
import { AttendanceRing } from "@/components/attendance-ring";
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
  results,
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

  const [attendanceSummary, feeSummary, activeHold, assignmentSummary, announcementRows, completedAttendanceSessions, portalNotifications] = await Promise.all([
    db.select({ total: count() }).from(attendance).where(eq(attendance.studentId, user.id)),
    db.select({
      currency: feeSchedules.currency,
      balance: sql<number>`coalesce(sum(greatest(${feeSchedules.amount} - ${feeSchedules.paid}, 0)), 0)`,
    }).from(feeSchedules).where(eq(feeSchedules.studentId, user.id)).groupBy(feeSchedules.currency),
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
    enrollment
      ? db.select({
          id: timetableSessions.id,
          startsAt: timetableSessions.startsAt,
          endsAt: timetableSessions.endsAt,
        }).from(timetableSessions).where(and(
          eq(timetableSessions.classId, enrollment.classId),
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

  const hasFeeBalance = feeSummary.some((item) => Number(item.balance) > 0);
  const feeBalanceLabel = feeSummary.map((item) => `${item.currency} ${Number(item.balance).toLocaleString()}`).join(" · ") || "No fee schedule";
  const registrationNumber = user.registrationNumber ?? "Not assigned";
  const publishedResults = user.role === "student" ? await db.select({ assessmentType: exams.assessmentType }).from(results)
    .innerJoin(exams, eq(results.examId, exams.id)).where(and(eq(results.studentId, user.id), eq(results.published, true))) : [];

  return (
    <PortalShell title="Student Portal" nav={nav}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="display-font text-3xl font-bold">Welcome, {greetingName}</h1>
          <p className="text-sm opacity-60">Here&apos;s your learning overview.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/student/ai-tutor">
            <GlassButton className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold">
              🎓 Ask AI Tutor
            </GlassButton>
          </Link>
          <Link href="/student/library"><GlassButton variant="glass">📚 Open learning library</GlassButton></Link>
          <Link href="/student/certificates"><GlassButton variant="glass">🏅 My certificates</GlassButton></Link>
          <Link href="/api/portal/documents/admission"><GlassButton variant="glass">Admission form PDF</GlassButton></Link>
          <Link href="/api/portal/documents/registration"><GlassButton variant="glass">Print registration form</GlassButton></Link>
          <a href="/forms/DLA_Student_Registration_Form_2027.docx" download><GlassButton variant="glass">Download original Word form</GlassButton></a>
          <Link href="/student-rules"><GlassButton variant="glass">Student rules</GlassButton></Link>
          <Link href="/api/portal/documents/student-rules"><GlassButton variant="glass">Download rules PDF</GlassButton></Link>
          {publishedResults.length > 0 && <Link href="/api/portal/documents/results"><GlassButton>Test & exam results PDF</GlassButton></Link>}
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
                Class is live right now! Click to join your teacher and classmates.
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

      <GlassCard className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5" strong>
        <div>
          <div className="mb-3 font-semibold">Student identity card</div>
          <StudentIdCard
            name={user.displayName ?? "Student"}
            registrationNumber={registrationNumber}
            department={enrollment?.departmentName ?? "Pending placement"}
            level={enrollment?.levelName ?? "Not assigned"}
            photoUrl={user.avatarUrl ? `${user.avatarUrl}?v=${user.updatedAt.getTime()}` : undefined}
            verificationUrl={`${process.env.NEXT_PUBLIC_APP_URL ?? "https://dreamlanguagesug.online"}/verify/student/${user.id}`}
          />
        </div>
        <div className="grid gap-3">
          <ProfilePhotoControl />
          {user.avatarStorageKey && user.documentStampedAt ? (
            <Link href="/api/portal/documents/id" className="btn-glass btn-glass-primary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold">Download printable student ID</Link>
          ) : <p className="max-w-sm text-xs text-[var(--warning)]">Upload a passport photo and ask an administrator or the Head of Academics to stamp your ID.</p>}
        </div>
      </GlassCard>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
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
        <GlassCard className="p-5">
          <div className="text-xs font-semibold opacity-60 uppercase">Fee Balance</div>
          <div className="text-base font-bold mt-1">{feeBalanceLabel}</div>
          <Badge tone={activeHold.length ? "warning" : "success"} className="mt-2">
            {activeHold.length ? "ON HOLD" : hasFeeBalance ? "BALANCE DUE" : "CLEAR"}
          </Badge>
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
                  ? `${formatSchoolDateTime(upcomingSessions[0].startsAt)}${upcomingSessions[0].room ? ` · ${upcomingSessions[0].room}` : ""}`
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
                  <span>{formatSchoolDateTime(session.startsAt)} · {session.title}</span>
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
    </PortalShell>
  );
}
