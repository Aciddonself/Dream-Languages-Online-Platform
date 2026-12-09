import { and, asc, eq, inArray } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { ResultReviewQueue, type PendingResult } from "@/components/result-review-queue";
import { db } from "@/db";
import { classes, enrolments, exams, results, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import { ResultMarksEntry } from "@/components/result-marks-entry";

export async function ResultReviewDashboard({ roles, title }: { roles: string[]; title: string }) {
  await requireRole(roles);
  let dashboardData: Awaited<ReturnType<typeof loadDashboardData>>;
  try {
    dashboardData = await loadDashboardData();
  } catch (error) {
    console.error("Could not load academic result review dashboard:", error);
    return <PortalShell title={title} nav={[]}>
      <h1 className="display-font mb-2 text-3xl font-bold">Results review and publishing</h1>
      <GlassCard className="p-5" strong>
        <h2 className="font-semibold">Results could not be loaded</h2>
        <p className="mt-2 text-sm opacity-75">The results service could not read the current database structure. Apply the latest LMS database migrations, including <code>0022_result_skill_marks.sql</code>, to the Supabase database configured for this site, then reload this page. If the issue remains, check the Railway runtime logs for the database error.</p>
      </GlassCard>
    </PortalShell>;
  }
  const [rows, assessmentRows, rosterRows] = dashboardData;

  async function loadDashboardData() { return Promise.all([db.select({
    id: results.id,
    studentId: results.studentId,
    firstName: users.firstName,
    lastName: users.lastName,
    displayName: users.displayName,
    registrationNumber: users.registrationNumber,
    examTitle: exams.title,
    assessmentType: exams.assessmentType,
    className: classes.name,
    score: results.score,
    listening: results.listening,
    speaking: results.speaking,
    writing: results.writing,
    grammar: results.grammar,
    grade: results.grade,
    comments: results.comments,
    createdAt: results.createdAt,
    documentStampedAt: users.documentStampedAt,
    documentStamperName: users.documentStamperName,
    documentStamperTitle: users.documentStamperTitle,
  }).from(results)
    .innerJoin(users, eq(results.studentId, users.id))
    .innerJoin(exams, eq(results.examId, exams.id))
    .leftJoin(classes, eq(results.classId, classes.id))
    .where(eq(results.published, false))
    .orderBy(asc(results.createdAt)),
    db.select({ id: exams.id, title: exams.title, assessmentType: exams.assessmentType, classId: exams.classId, className: classes.name })
      .from(exams).leftJoin(classes, eq(exams.classId, classes.id)).orderBy(asc(exams.title)).limit(500),
    db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, displayName: users.displayName, registrationNumber: users.registrationNumber, classId: classes.id, className: classes.name })
      .from(enrolments).innerJoin(users, eq(enrolments.studentId, users.id)).innerJoin(classes, eq(enrolments.classId, classes.id))
      .where(and(eq(enrolments.status, "active"), eq(users.role, "student"), inArray(users.status, ["active", "registered"]))).orderBy(asc(classes.name), asc(users.firstName)).limit(3000),
  ] as const); }

  const pending: PendingResult[] = rows.map((row) => ({
    id: row.id,
    studentId: row.studentId ?? "",
    studentName: row.displayName ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || "Student"),
    registrationNumber: row.registrationNumber,
    examTitle: row.examTitle,
    assessmentType: row.assessmentType,
    className: row.className ?? "Class not set",
    score: row.score,
    listening: row.listening,
    speaking: row.speaking,
    writing: row.writing,
    grammar: row.grammar,
    grade: row.grade,
    comments: row.comments,
    createdAt: row.createdAt.toISOString(),
    documentStampedAt: row.documentStampedAt?.toISOString() ?? null,
    documentStamperName: row.documentStamperName,
    documentStamperTitle: row.documentStamperTitle,
  }));
  const assessments = assessmentRows.map((row) => ({ ...row, classId: row.classId ?? null }));
  const students = rosterRows.map((row) => ({ id: row.id, name: row.displayName ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || "Student"), registrationNumber: row.registrationNumber, classId: row.classId, className: row.className }));

  return <PortalShell title={title} nav={[]}>
    <h1 className="display-font mb-2 text-3xl font-bold">Results review and publishing</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Review each teacher submission, apply or confirm the official student stamp, then publish. Students only see results after the final publish action.</p>
    <GlassCard className="p-5" strong>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Waiting for review</h2>
        <span className="rounded-full border border-white/15 px-3 py-1 text-sm">{pending.length} pending</span>
      </div>
      <ResultMarksEntry assessments={assessments} students={students} />
      <ResultReviewQueue results={pending} />
    </GlassCard>
  </PortalShell>;
}
