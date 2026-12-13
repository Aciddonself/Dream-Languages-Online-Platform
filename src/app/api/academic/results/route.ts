import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, departments, enrolments, examAttempts, examQuestions, exams, results, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { gradeForLanguage } from "@/lib/language-assessments";

const skills = {
  listening: z.number().int().min(0).max(25).optional(),
  speaking: z.number().int().min(0).max(25).optional(),
  writing: z.number().int().min(0).max(25).optional(),
  reading: z.number().int().min(0).max(25).optional(),
  translation: z.number().int().min(0).max(25).optional(),
  grammar: z.number().int().min(0).max(25).optional(),
};
type Marks = { listening?: number; speaking?: number; writing?: number; reading?: number; grammar?: number; translation?: number };
const hasCompleteSkills = (data: Marks) => [data.listening, data.speaking, data.writing, data.reading ?? data.grammar].filter((value) => value !== undefined).length === 4;
const skillCount = (data: Marks) => [data.listening, data.speaking, data.writing, data.reading ?? data.grammar].filter((value) => value !== undefined).length;
const totalFromSkills = (data: Marks) => Math.round(((data.listening ?? 0) + (data.speaking ?? 0) + (data.writing ?? 0) + (data.reading ?? data.grammar ?? 0) + (data.translation ?? 0)) / (data.translation === undefined ? 100 : 125) * 100);

const schema = z.object({
  examId: z.string().uuid(),
  studentId: z.string().uuid(),
  score: z.number().int().min(0).max(100).optional(),
  ...skills,
  grade: z.string().trim().max(32).optional(),
  comments: z.string().trim().max(2000).optional(),
  specialCase: z.boolean().default(false),
  specialCaseReason: z.string().trim().max(1000).optional(),
}).refine((data) => skillCount(data) === 0 || hasCompleteSkills(data), { message: "Enter all four skill marks, or submit an automatically scored online assessment.", path: ["listening"] });

const correctionSchema = z.object({
  examId: z.string().uuid(),
  studentId: z.string().uuid(),
  score: z.number().int().min(0).max(100).optional(),
  ...skills,
  grade: z.string().trim().max(32).optional(),
  comments: z.string().trim().max(2000).optional(),
  reason: z.string().trim().min(3).max(1000),
}).refine((data) => skillCount(data) === 0 || hasCompleteSkills(data), { message: "Enter all four skill marks or leave them all empty.", path: ["listening"] })
  .refine((data) => data.score !== undefined || hasCompleteSkills(data), { message: "A corrected total or all four skill marks are required.", path: ["score"] });

export async function PATCH(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["head_academics", "super_admin", "admin"].includes(actor.role)) {
    return NextResponse.json({ error: "Only the Head of Academics or school administrator can correct published marks" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const parsed = correctionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { examId, studentId, comments, reason } = parsed.data;
  const score = hasCompleteSkills(parsed.data) ? totalFromSkills(parsed.data) : parsed.data.score!;
  const outcome = await db.transaction(async (tx: any) => {
    const [existing] = await tx.select().from(results).where(and(eq(results.examId, examId), eq(results.studentId, studentId))).limit(1);
    if (!existing?.published) return { error: "Published result not found" as const, status: 404 as const };
    const [exam] = await tx.select({ assessmentType: exams.assessmentType, departmentCode: departments.code }).from(exams)
      .leftJoin(classes, eq(exams.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id))
      .where(eq(exams.id, examId)).limit(1);
    if (!exam) return { error: "Assessment not found" as const, status: 404 as const };
    if (parsed.data.translation !== undefined && !["CHI", "MAN"].includes(exam.departmentCode ?? "")) return { error: "Translation marks are only valid for Chinese HSK 7–9 assessments" as const, status: 400 as const };

    const alreadyPromoted = existing.promotionStatus === "promoted";
    const promotionStatus = alreadyPromoted
      ? "promoted"
      : exam.assessmentType === "final_exam"
      ? score < 60 ? "not_eligible" : "pending"
        : existing.promotionStatus;
    const promotionReason = alreadyPromoted
      ? `Marks corrected by ${actor.role}; the student's existing class placement is unchanged pending republication. Correction reason: ${reason}`
      : exam.assessmentType === "final_exam"
        ? score < 60
          ? "Corrected final examination score is below the 60% pass mark."
          : "Mark corrected; review class progression before promotion."
        : existing.promotionReason;
    const [updated] = await tx.update(results).set({
      score,
      listening: hasCompleteSkills(parsed.data) ? parsed.data.listening : existing.listening,
      speaking: hasCompleteSkills(parsed.data) ? parsed.data.speaking : existing.speaking,
      writing: hasCompleteSkills(parsed.data) ? parsed.data.writing : existing.writing,
      reading: hasCompleteSkills(parsed.data) ? (parsed.data.reading ?? parsed.data.grammar) : existing.reading,
      translation: hasCompleteSkills(parsed.data) ? parsed.data.translation ?? null : existing.translation,
      grade: gradeForLanguage(exam.departmentCode, score),
      comments: comments || null,
      published: false,
      publishedAt: null,
      promotionStatus,
      promotionReason,
      promotionReviewedBy: actor.id,
    }).where(eq(results.id, existing.id)).returning({ id: results.id });
    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "correct_published_result",
      entityType: "result",
      entityId: updated.id,
      before: { score: existing.score, listening: existing.listening, speaking: existing.speaking, writing: existing.writing, reading: existing.reading, translation: existing.translation, grammar: existing.grammar, grade: existing.grade, comments: existing.comments, published: existing.published, publishedAt: existing.publishedAt, promotionStatus: existing.promotionStatus },
      after: { score, listening: hasCompleteSkills(parsed.data) ? parsed.data.listening : existing.listening, speaking: hasCompleteSkills(parsed.data) ? parsed.data.speaking : existing.speaking, writing: hasCompleteSkills(parsed.data) ? parsed.data.writing : existing.writing, reading: hasCompleteSkills(parsed.data) ? (parsed.data.reading ?? parsed.data.grammar) : existing.reading, translation: hasCompleteSkills(parsed.data) ? parsed.data.translation ?? null : existing.translation, grade: gradeForLanguage(exam.departmentCode, score), comments: comments || null, published: false, publishedAt: null, promotionStatus, promotionReason, reason },
    });
    return { resultId: updated.id, promotionStatus, promotionReason, needsRepublication: true };
  });

  if ("error" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true, ...outcome, message: "Correction saved for review. The previous report card is no longer available; publish the corrected result to release the updated report card." });
}

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["teacher", "head_academics", "super_admin", "admin"].includes(actor.role)) {
    return NextResponse.json({ error: "Academic staff access required" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { examId, studentId, comments, specialCase, specialCaseReason } = parsed.data;
  if (specialCase || specialCaseReason) {
    return NextResponse.json({ error: "Promotion decisions are recorded by admin or HOD during result review." }, { status: 403 });
  }

  const [exam] = await db.select({ id: exams.id, assessmentType: exams.assessmentType, teacherId: exams.teacherId, classId: exams.classId, departmentCode: departments.code })
    .from(exams).leftJoin(classes, eq(exams.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id))
    .where(eq(exams.id, examId)).limit(1);
  if (!exam) return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  if (parsed.data.translation !== undefined && !["CHI", "MAN"].includes(exam.departmentCode ?? "")) return NextResponse.json({ error: "Translation marks are only valid for Chinese HSK 7–9 assessments" }, { status: 400 });
  if (actor.role === "teacher" && exam.teacherId !== actor.id) {
    return NextResponse.json({ error: "You can submit marks only for your own assessments" }, { status: 403 });
  }
  const examClassId = exam.classId;
  if (!examClassId) return NextResponse.json({ error: "Assign this assessment to a class before submitting results" }, { status: 409 });
  const [student] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, studentId), eq(users.role, "student"))).limit(1);
  if (!student) return NextResponse.json({ error: "Student account not found" }, { status: 404 });
  const [enrollment] = await db.select({ id: enrolments.id }).from(enrolments).where(and(
    eq(enrolments.studentId, student.id),
    eq(enrolments.classId, examClassId),
    eq(enrolments.status, "active"),
  )).limit(1);
  if (!enrollment) return NextResponse.json({ error: "Student is not actively enrolled in this assessment class" }, { status: 409 });
  const [onlineQuestion] = await db.select({ id: examQuestions.id }).from(examQuestions)
    .where(eq(examQuestions.examId, exam.id)).limit(1);
  const [onlineAttempt] = await db.select({ status: examAttempts.status, score: examAttempts.score })
    .from(examAttempts)
    .where(and(eq(examAttempts.examId, exam.id), eq(examAttempts.studentId, student.id)))
    .limit(1);
  if (onlineQuestion && !onlineAttempt) {
    return NextResponse.json({ error: "This student must complete the online assessment before a result can be published" }, { status: 409 });
  }
  if (onlineQuestion && hasCompleteSkills(parsed.data)) {
    return NextResponse.json({ error: "Online question assessments use the system-calculated score. Skill marks are for manually marked assessments." }, { status: 409 });
  }
  if (!onlineQuestion && !hasCompleteSkills(parsed.data)) {
    return NextResponse.json({ error: "Enter all four department skill marks. Each component is marked out of 25." }, { status: 400 });
  }
  const score = onlineQuestion ? parsed.data.score : totalFromSkills(parsed.data);
  if (score === undefined) return NextResponse.json({ error: "Enter all four skill marks to calculate the total." }, { status: 400 });
  if (onlineQuestion && onlineAttempt) {
    if (onlineAttempt.status !== "submitted" || onlineAttempt.score === null) {
      return NextResponse.json({ error: "This online assessment has not been submitted and scored yet" }, { status: 409 });
    }
    if (score !== onlineAttempt.score) {
      return NextResponse.json({ error: "Online assessment results must match the server-calculated attempt score. Ask the Head of Academics to record an audited correction if needed." }, { status: 409 });
    }
  }

  const outcome = await db.transaction(async (tx: any) => {
    const [existing] = await tx.select().from(results).where(and(eq(results.studentId, student.id), eq(results.examId, exam.id))).limit(1);
    if (existing?.published) return { error: "This result has already been published. Contact the Head of Academics for a correction.", status: 409 as const };
    const resultValues = {
      studentId: student.id,
      examId: exam.id,
      classId: examClassId,
      score,
      listening: hasCompleteSkills(parsed.data) ? parsed.data.listening : null,
      speaking: hasCompleteSkills(parsed.data) ? parsed.data.speaking : null,
      writing: hasCompleteSkills(parsed.data) ? parsed.data.writing : null,
      reading: hasCompleteSkills(parsed.data) ? (parsed.data.reading ?? parsed.data.grammar) : null,
      translation: hasCompleteSkills(parsed.data) ? parsed.data.translation ?? null : null,
      grammar: null,
      grade: gradeForLanguage(exam.departmentCode, score),
      comments: comments || null,
      published: false,
      publishedAt: null,
      promotionStatus: "pending",
      promotionReason: exam.assessmentType === "final_exam" ? "Awaiting admin or HOD review before the promotion decision." : null,
      promotionReviewedBy: null,
      promotedAt: null,
    };
    const [pendingResult] = existing
      ? await tx.update(results).set(resultValues).where(eq(results.id, existing.id)).returning({ id: results.id })
      : await tx.insert(results).values(resultValues).returning({ id: results.id });
    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "submit_result_for_review",
      entityType: "result",
      entityId: pendingResult.id,
      after: { studentId: student.id, examId: exam.id, score, listening: parsed.data.listening ?? null, speaking: parsed.data.speaking ?? null, writing: parsed.data.writing ?? null, reading: parsed.data.reading ?? parsed.data.grammar ?? null, translation: parsed.data.translation ?? null, assessmentType: exam.assessmentType, enteredByRole: actor.role },
    });
    return { resultId: pendingResult.id };
  });

  if ("error" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true, ...outcome, message: "Result submitted to admin and HOD for review." }, { status: 201 });
}
