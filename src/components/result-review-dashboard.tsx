import { asc, eq } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { ResultReviewQueue, type PendingResult } from "@/components/result-review-queue";
import { db } from "@/db";
import { classes, exams, results, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export async function ResultReviewDashboard({ roles, title }: { roles: string[]; title: string }) {
  await requireRole(roles);
  const rows = await db.select({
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
    .orderBy(asc(results.createdAt));

  const pending: PendingResult[] = rows.map((row) => ({
    id: row.id,
    studentId: row.studentId ?? "",
    studentName: row.displayName ?? ([row.firstName, row.lastName].filter(Boolean).join(" ") || "Student"),
    registrationNumber: row.registrationNumber,
    examTitle: row.examTitle,
    assessmentType: row.assessmentType,
    className: row.className ?? "Class not set",
    score: row.score,
    grade: row.grade,
    comments: row.comments,
    createdAt: row.createdAt.toISOString(),
    documentStampedAt: row.documentStampedAt?.toISOString() ?? null,
    documentStamperName: row.documentStamperName,
    documentStamperTitle: row.documentStamperTitle,
  }));

  return <PortalShell title={title} nav={[]}>
    <h1 className="display-font mb-2 text-3xl font-bold">Results review and publishing</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Review each teacher submission, apply or confirm the official student stamp, then publish. Students only see results after the final publish action.</p>
    <GlassCard className="p-5" strong>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold">Waiting for review</h2>
        <span className="rounded-full border border-white/15 px-3 py-1 text-sm">{pending.length} pending</span>
      </div>
      <ResultReviewQueue results={pending} />
    </GlassCard>
  </PortalShell>;
}
