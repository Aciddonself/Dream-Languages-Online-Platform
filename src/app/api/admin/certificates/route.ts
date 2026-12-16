import { and, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, certificates, classes, departments, enrolments, exams, feeSchedules, levels, results, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const schema = z.object({ studentId: z.string().uuid(), departmentId: z.string().uuid() }).strict();
type CompletedLevel = { classId: string; levelId: string; code: string; name: string; className: string; completedAt: string | null };
type CandidateGroup = {
  studentId: string; studentName: string; registrationNumber: string | null; departmentId: string; departmentName: string;
  levels: CompletedLevel[];
};

async function completedLanguageLevels(studentId?: string, departmentId?: string) {
  return db.select({
    studentId: users.id,
    displayName: users.displayName,
    firstName: users.firstName,
    lastName: users.lastName,
    registrationNumber: users.registrationNumber,
    departmentId: departments.id,
    departmentName: departments.name,
    classId: classes.id,
    className: classes.name,
    levelId: levels.id,
    levelCode: levels.code,
    levelName: levels.name,
    levelOrder: levels.order,
    completedAt: results.publishedAt,
  }).from(enrolments)
    .innerJoin(users, eq(enrolments.studentId, users.id))
    .innerJoin(classes, eq(enrolments.classId, classes.id))
    .innerJoin(departments, eq(classes.departmentId, departments.id))
    .innerJoin(levels, eq(classes.levelId, levels.id))
    .innerJoin(results, and(eq(results.studentId, users.id), eq(results.classId, classes.id), eq(results.published, true), inArray(results.promotionStatus, ["promoted", "completed"])))
    .innerJoin(exams, and(eq(exams.id, results.examId), eq(exams.assessmentType, "final_exam")))
    .where(and(
      eq(enrolments.status, "completed"),
      eq(users.role, "student"),
      ...(studentId ? [eq(users.id, studentId)] : []),
      ...(departmentId ? [eq(departments.id, departmentId)] : []),
    ))
    .orderBy(desc(results.publishedAt), levels.order);
}

function displayName(row: { displayName: string | null; firstName: string | null; lastName: string | null }) {
  return row.displayName || [row.firstName, row.lastName].filter(Boolean).join(" ") || "Student";
}

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin"].includes(actor.role)) return NextResponse.json({ error: "Administrator access required" }, { status: 403 });
  try {
    const queryNames = ["completed results and course records", "student fee schedules", "issued certificate records", "active course records"];
    const queryResults = await Promise.allSettled([
      completedLanguageLevels(),
      db.select({ studentId: feeSchedules.studentId, amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency }).from(feeSchedules),
      db.select({ studentId: certificates.studentId, departmentId: certificates.departmentId, certificateNumber: certificates.certificateNumber, issuedAt: certificates.issuedAt }).from(certificates),
      db.select({ studentId: enrolments.studentId, departmentId: classes.departmentId }).from(enrolments).innerJoin(classes, eq(enrolments.classId, classes.id)).where(eq(enrolments.status, "active")),
    ]);
    const failedQuery = queryResults.findIndex((result) => result.status === "rejected");
    if (failedQuery >= 0) {
      const rejected = queryResults[failedQuery];
      const cause = rejected.status === "rejected" ? rejected.reason : undefined;
      const details = cause && typeof cause === "object" ? cause as { code?: unknown; table?: unknown; column?: unknown } : {};
      const code = typeof details.code === "string" ? details.code : undefined;
      console.error("Certificate candidate query failed", { stage: queryNames[failedQuery], code, table: details.table, column: details.column, cause });
      return NextResponse.json({ error: `Could not load certificate candidates: the ${queryNames[failedQuery]} query failed${code ? ` (database code ${code})` : ""}. Check the matching Railway runtime log for the missing database field or table.` }, { status: 500 });
    }
    const [levelsDone, fees, issued, activeEnrollments] = queryResults.map((result) => result.status === "fulfilled" ? result.value : []) as [Awaited<ReturnType<typeof completedLanguageLevels>>, { studentId: string | null; amount: number; paid: number; currency: string }[], { studentId: string; departmentId: string; certificateNumber: string | null; issuedAt: Date }[], { studentId: string; departmentId: string | null }[]];
    const activeDepartmentPairs = new Set(activeEnrollments.map((row) => `${row.studentId}:${row.departmentId}`));
    const feeTotals = new Map<string, Map<string, number>>();
    for (const fee of fees) {
      if (!fee.studentId) continue;
      const totals = feeTotals.get(fee.studentId) ?? new Map<string, number>();
      totals.set(fee.currency, (totals.get(fee.currency) ?? 0) + Math.max(0, fee.amount - fee.paid));
      feeTotals.set(fee.studentId, totals);
    }
    const grouped = new Map<string, CandidateGroup>();
    for (const row of levelsDone) {
      const key = `${row.studentId}:${row.departmentId}`;
      const item: CandidateGroup = grouped.get(key) ?? {
        studentId: row.studentId, studentName: displayName(row), registrationNumber: row.registrationNumber,
        departmentId: row.departmentId, departmentName: row.departmentName, levels: [] as CompletedLevel[],
      };
      if (row.levelId && !item.levels.some((level) => level.levelId === row.levelId)) item.levels.push({
        classId: row.classId, levelId: row.levelId, code: row.levelCode, name: row.levelName, className: row.className,
        completedAt: row.completedAt?.toISOString() ?? null,
      });
      grouped.set(key, item);
    }
    const candidates = [...grouped.values()].map((item) => {
      const balances = [...(feeTotals.get(item.studentId) ?? new Map<string, number>())].map(([currency, amount]) => ({ currency, amount }));
      const hasFeeRecords = feeTotals.has(item.studentId);
      const issuedCertificate = issued.find((certificate) => certificate.studentId === item.studentId && certificate.departmentId === item.departmentId);
      const courseCompleted = !activeDepartmentPairs.has(`${item.studentId}:${item.departmentId}`);
      return { ...item, levels: item.levels.sort((a, b) => a.name.localeCompare(b.name)), balances, feesCleared: hasFeeRecords && balances.every((balance) => balance.amount === 0), courseCompleted, issuedCertificate: issuedCertificate ? { certificateNumber: issuedCertificate.certificateNumber, issuedAt: issuedCertificate.issuedAt.toISOString() } : null };
    }).sort((a, b) => a.studentName.localeCompare(b.studentName));
    return NextResponse.json({ candidates });
  } catch (error) {
    console.error("Could not load completion certificate candidates", error);
    return NextResponse.json({ error: "Could not load completed students. Confirm the latest certificate and finance migrations are applied." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin"].includes(actor.role)) return NextResponse.json({ error: "Only an administrator can approve completion and zero-balance certificates." }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a student and language department." }, { status: 400 });

  try {
    const levelsDone = await completedLanguageLevels(parsed.data.studentId, parsed.data.departmentId);
    const uniqueLevels: CompletedLevel[] = [];
    for (const row of levelsDone) {
      if (row.levelId && !uniqueLevels.some((level) => level.levelId === row.levelId)) uniqueLevels.push({
        classId: row.classId, levelId: row.levelId, code: row.levelCode, name: row.levelName, className: row.className,
        completedAt: row.completedAt?.toISOString() ?? null,
      });
    }
    uniqueLevels.sort((a, b) => a.name.localeCompare(b.name));
    if (!levelsDone.length || !uniqueLevels.length) return NextResponse.json({ error: "No passed, published final examination and completed enrolment were found for this student and department." }, { status: 409 });
    const [activeCourse] = await db.select({ id: enrolments.id }).from(enrolments).innerJoin(classes, eq(enrolments.classId, classes.id)).where(and(eq(enrolments.studentId, parsed.data.studentId), eq(classes.departmentId, parsed.data.departmentId), eq(enrolments.status, "active"))).limit(1);
    if (activeCourse) return NextResponse.json({ error: "The student still has an active course in this language department. Approve the completion certificate after the final level is completed." }, { status: 409 });

    const fees = await db.select({ amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency }).from(feeSchedules).where(eq(feeSchedules.studentId, parsed.data.studentId));
    if (!fees.length) return NextResponse.json({ error: "A fee record is required before the school can approve fee clearance." }, { status: 409 });
    const outstanding = fees.reduce((total, fee) => total + Math.max(0, fee.amount - fee.paid), 0);
    if (outstanding !== 0) return NextResponse.json({ error: "The student still has an outstanding balance. Clear or correct all fee schedules before approval." }, { status: 409 });

    const [existing] = await db.select({ id: certificates.id }).from(certificates).where(and(eq(certificates.studentId, parsed.data.studentId), eq(certificates.departmentId, parsed.data.departmentId))).limit(1);
    if (existing) return NextResponse.json({ error: "A completion certificate was already issued for this student and department." }, { status: 409 });
    const [student] = levelsDone;
    const [department] = await db.select({ name: departments.name }).from(departments).where(eq(departments.id, parsed.data.departmentId)).limit(1);
    if (!student || !department) return NextResponse.json({ error: "Student or department was not found." }, { status: 404 });
    const issuedAt = new Date();
    const certificateNumber = `DLA-CERT-${issuedAt.getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const verifyCode = randomUUID();
    const levelNames = uniqueLevels.map((item) => `${item.code} — ${item.name}`);
    let completedAt: Date | null = null;
    for (const row of levelsDone) if (row.completedAt && (!completedAt || row.completedAt > completedAt)) completedAt = row.completedAt;
    const [certificate] = await db.insert(certificates).values({
      studentId: student.studentId,
      classId: uniqueLevels.at(-1)?.classId ?? null,
      departmentId: parsed.data.departmentId,
      departmentName: department.name,
      level: levelNames.join(", "),
      completedLevels: uniqueLevels,
      certificateNumber,
      feeBalanceAtIssue: 0,
      feeClearedAt: issuedAt,
      completedAt: completedAt ?? issuedAt,
      issuedBy: actor.id,
      issuedAt,
      verifyCode,
    }).returning({ id: certificates.id, certificateNumber: certificates.certificateNumber });
    await db.insert(auditLogs).values({ actorId: actor.id, action: "approve_completion_and_zero_balance_certificate", entityType: "certificate", entityId: certificate.id, after: { studentId: student.studentId, departmentId: parsed.data.departmentId, department: department.name, completedLevels: uniqueLevels, feeBalance: 0, certificateNumber } });
    return NextResponse.json({ ok: true, certificate, message: "Completion and zero-balance clearance approved. The student can download the certificate and confirmation letter." }, { status: 201 });
  } catch (error) {
    console.error("Could not approve completion certificate", error);
    return NextResponse.json({ error: "Certificate approval could not be saved. Confirm the completion certificate migration is applied." }, { status: 500 });
  }
}
