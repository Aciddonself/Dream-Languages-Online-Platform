import { and, asc, eq, inArray } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { ResultReviewQueue, type PendingResult } from "@/components/result-review-queue";
import { db } from "@/db";
import { classes, departments, enrolments, exams, results, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import { ResultMarksEntry } from "@/components/result-marks-entry";
import { FailedPromotionQueue, type FailedPromotion } from "@/components/failed-promotion-queue";
import Link from "next/link";

function findDatabaseErrorCode(error: unknown): string {
  const visited = new Set<object>();
  const pending: unknown[] = [error];
  while (pending.length) {
    const current = pending.shift();
    if (typeof current !== "object" || current === null || visited.has(current)) continue;
    visited.add(current);
    const candidate = current as { code?: unknown; sqlState?: unknown; sqlstate?: unknown; cause?: unknown; originalError?: unknown; errors?: unknown };
    const code = candidate.code ?? candidate.sqlState ?? candidate.sqlstate;
    if (typeof code === "string" && (/^[0-9A-Z]{5}$/.test(code) || /^[A-Z][A-Z0-9_]{1,19}$/.test(code))) return code;
    if (candidate.cause) pending.push(candidate.cause);
    if (candidate.originalError) pending.push(candidate.originalError);
    if (Array.isArray(candidate.errors)) pending.push(...candidate.errors);
  }
  return "";
}

function findMissingDatabaseColumn(error: unknown): string {
  const visited = new Set<object>();
  const pending: unknown[] = [error];
  while (pending.length) {
    const current = pending.shift();
    if (typeof current !== "object" || current === null || visited.has(current)) continue;
    visited.add(current);
    const candidate = current as { column?: unknown; message?: unknown; cause?: unknown; originalError?: unknown; errors?: unknown };
    if (typeof candidate.column === "string" && candidate.column.trim()) return candidate.column;
    if (typeof candidate.message === "string") {
      const match = candidate.message.match(/column [\"']([^\"']+)[\"'] does not exist/i);
      if (match?.[1]) return match[1];
    }
    if (candidate.cause) pending.push(candidate.cause);
    if (candidate.originalError) pending.push(candidate.originalError);
    if (Array.isArray(candidate.errors)) pending.push(...candidate.errors);
  }
  return "";
}

export async function ResultReviewDashboard({ roles, title }: { roles: string[]; title: string }) {
  await requireRole(roles);
  const canManuallyPromote = roles.some((role) => ["admin", "super_admin"].includes(role));
  let dashboardData: Awaited<ReturnType<typeof loadDashboardData>>;
  try {
    dashboardData = await loadDashboardData();
  } catch (error) {
    console.error("Could not load academic result review dashboard:", error);
    const errorCode = findDatabaseErrorCode(error);
    const missingColumn = errorCode === "42703" ? findMissingDatabaseColumn(error) : "";
    const databaseDetail = errorCode === "42703"
      ? `The production database is missing the column${missingColumn ? ` \"${missingColumn}\"` : " required by the results dashboard"}.`
      : errorCode === "42P01"
        ? "The database is missing a required table."
        : errorCode === "28P01"
          ? "The production database rejected its configured credentials."
          : errorCode === "3D000"
            ? "The configured production database does not exist."
            : errorCode === "ENOTFOUND"
              ? "The production database hostname could not be resolved."
              : errorCode === "ECONNREFUSED"
                ? "The production database refused the connection."
                : errorCode === "ETIMEDOUT"
                  ? "The connection to the production database timed out."
                  : errorCode === "ECONNRESET"
              ? "The production database connection was reset."
              : errorCode === "ENETUNREACH" || errorCode === "EHOSTUNREACH"
                ? "Railway cannot reach the configured production database host over the network."
                : errorCode === "EAI_AGAIN"
                  ? "DNS lookup for the production database host failed temporarily."
                  : errorCode ? `The database request failed with code ${errorCode}.` : "";
    return <PortalShell title={title} nav={[]}>
      <h1 className="display-font mb-2 text-3xl font-bold">Results review and publishing</h1>
      <GlassCard className="p-5" strong>
        <h2 className="font-semibold">Results could not be loaded</h2>
        <p className="mt-2 text-sm opacity-75">{databaseDetail || "The results query failed while reading the production database; no database error code was available."}{errorCode && <span className="ml-1">Diagnostic code: <code>{errorCode}</code>.</span>} Check Railway’s pre-deploy logs for <code>npm run db:migrate</code> and the runtime logs for “Could not load academic result review dashboard.” The database URL configured in Railway must point to the same Supabase project used by the live LMS.</p>
      </GlassCard>
    </PortalShell>;
  }
  const [rows, assessmentRows, rosterRows, failedRows] = dashboardData;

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
    reading: results.reading,
    translation: results.translation,
    grammar: results.grammar,
    departmentCode: departments.code,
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
    .leftJoin(departments, eq(classes.departmentId, departments.id))
    .where(eq(results.published, false))
    .orderBy(asc(results.createdAt)),
    db.select({ id: exams.id, title: exams.title, assessmentType: exams.assessmentType, classId: exams.classId, className: classes.name, departmentCode: departments.code })
      .from(exams).leftJoin(classes, eq(exams.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).orderBy(asc(exams.title)).limit(500),
    db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, displayName: users.displayName, registrationNumber: users.registrationNumber, classId: classes.id, className: classes.name })
      .from(enrolments).innerJoin(users, eq(enrolments.studentId, users.id)).innerJoin(classes, eq(enrolments.classId, classes.id))
      .where(and(eq(enrolments.status, "active"), eq(users.role, "student"), inArray(users.status, ["active", "registered"]))).orderBy(asc(classes.name), asc(users.firstName)).limit(3000),
    canManuallyPromote ? db.select({
      id: results.id,
      studentId: results.studentId,
      firstName: users.firstName,
      lastName: users.lastName,
      displayName: users.displayName,
      registrationNumber: users.registrationNumber,
      className: classes.name,
      examTitle: exams.title,
      score: results.score,
      promotionReason: results.promotionReason,
    }).from(results)
      .innerJoin(users, eq(results.studentId, users.id))
      .innerJoin(exams, eq(results.examId, exams.id))
      .leftJoin(classes, eq(results.classId, classes.id))
      .where(and(eq(results.published, true), eq(results.promotionStatus, "not_eligible"), eq(exams.assessmentType, "final_exam")))
      .orderBy(asc(results.publishedAt)).limit(500) : Promise.resolve([]),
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
    reading: row.reading,
    translation: row.translation,
    grammar: row.grammar,
    departmentCode: row.departmentCode,
    grade: row.grade,
    comments: row.comments,
    createdAt: row.createdAt.toISOString(),
    documentStampedAt: row.documentStampedAt?.toISOString() ?? null,
    documentStamperName: row.documentStamperName,
    documentStamperTitle: row.documentStamperTitle,
  }));
  const assessments = assessmentRows.map((row) => ({ ...row, classId: row.classId ?? null }));
  const students = rosterRows.map((row) => ({ id: row.id, name: row.displayName ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || "Student"), registrationNumber: row.registrationNumber, classId: row.classId, className: row.className }));
  const failedPromotions: FailedPromotion[] = failedRows.map((row) => ({
    id: row.id,
    studentId: row.studentId ?? "",
    studentName: row.displayName ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || "Student"),
    registrationNumber: row.registrationNumber,
    className: row.className ?? "Class not set",
    examTitle: row.examTitle,
    score: row.score,
    promotionReason: row.promotionReason,
  }));

  return <PortalShell title={title} nav={[]}>
    <h1 className="display-font mb-2 text-3xl font-bold">Results review and publishing</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Review each teacher submission, apply or confirm the official student stamp, then publish. Students only see results after the final publish action. To correct a published mark, edit it in Academic assessments; the correction returns here for review and republication.</p>
    <Link href="/teacher/exams#correct-published-mark" className="glass mb-5 inline-flex rounded-xl px-4 py-2.5 font-semibold">Correct a published result</Link>
    <GlassCard className="p-5" strong>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Waiting for review</h2>
        <span className="rounded-full border border-white/15 px-3 py-1 text-sm">{pending.length} pending</span>
      </div>
      <ResultMarksEntry assessments={assessments} students={students} />
      <ResultReviewQueue results={pending} />
    </GlassCard>
    {canManuallyPromote && <GlassCard className="mt-5 p-5" strong>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Failed final exams awaiting an admin decision</h2>
          <p className="mt-1 text-sm opacity-70">These students remain in their current class until an administrator records an improvement condition and promotes them.</p>
        </div>
        <span className="rounded-full border border-white/15 px-3 py-1 text-sm">{failedPromotions.length} awaiting decision</span>
      </div>
      <FailedPromotionQueue results={failedPromotions} />
    </GlassCard>}
  </PortalShell>;
}

