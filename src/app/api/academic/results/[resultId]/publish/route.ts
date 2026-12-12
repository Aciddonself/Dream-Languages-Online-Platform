import { and, asc, count, eq, gt, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, enrolments, exams, feeSchedules, feeStructures, levels, results, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";

const schema = z.object({}).strict();

export async function POST(request: Request, { params }: { params: Promise<{ resultId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin", "head_academics"].includes(actor.role)) {
    return NextResponse.json({ error: "Only an administrator or Head of Academics can publish reviewed results" }, { status: 403 });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  if (!schema.safeParse(body).success) return NextResponse.json({ error: "Invalid publish request" }, { status: 400 });

  const { resultId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resultId)) {
    return NextResponse.json({ error: "Invalid result ID" }, { status: 400 });
  }

  const [pending] = await db.select({
    id: results.id,
    studentId: results.studentId,
    examId: results.examId,
    score: results.score,
    classId: results.classId,
    published: results.published,
    promotionStatus: results.promotionStatus,
    promotionReason: results.promotionReason,
    promotedAt: results.promotedAt,
    assessmentType: exams.assessmentType,
    studentStamp: users.documentStampedAt,
    studentStampName: users.documentStamperName,
    studentStampTitle: users.documentStamperTitle,
  }).from(results)
    .innerJoin(exams, eq(results.examId, exams.id))
    .innerJoin(users, eq(results.studentId, users.id))
    .where(eq(results.id, resultId)).limit(1);

  if (!pending) return NextResponse.json({ error: "Result not found" }, { status: 404 });
  if (pending.published) return NextResponse.json({ error: "This result has already been published" }, { status: 409 });
  if (!pending.studentStamp || !pending.studentStampName || !pending.studentStampTitle) {
    return NextResponse.json({ error: "Stamp this student’s official record before publishing the report result" }, { status: 409 });
  }

  const publishedAt = new Date();
  await db.transaction(async (tx) => {
    let promotionStatus: string | null = null;
    let promotionReason: string | null = null;
    let promotedAt: Date | null = null;
    let nextClassId: string | null = null;
    let previousClassId: string | null = null;
    let enrollmentId: string | null = null;
    let completedFinalClassId: string | null = null;

    if (pending.assessmentType === "final_exam") {
      if (pending.promotionStatus === "promoted") {
        promotionStatus = "promoted";
        promotionReason = pending.promotionReason ?? "The student was already promoted; republication keeps the current class placement.";
        promotedAt = pending.promotedAt;
      } else if (Number(pending.score ?? 0) < 65) {
        promotionStatus = "not_eligible";
        promotionReason = "Final examination score is below the 65% pass mark.";
      } else if (pending.classId && pending.studentId) {
        const [currentEnrollment] = await tx.select({
          id: enrolments.id,
          classId: classes.id,
          departmentId: classes.departmentId,
          programmeId: classes.programmeId,
          levelId: classes.levelId,
          currentLevelOrder: levels.order,
          currentLevelName: levels.name,
          currentLevelCode: levels.code,
        }).from(enrolments)
          .innerJoin(classes, eq(enrolments.classId, classes.id))
          .leftJoin(levels, eq(classes.levelId, levels.id))
          .where(and(eq(enrolments.studentId, pending.studentId), eq(enrolments.classId, pending.classId), eq(enrolments.status, "active")))
          .limit(1);
        previousClassId = currentEnrollment?.classId ?? null;
        enrollmentId = currentEnrollment?.id ?? null;
        if (!currentEnrollment?.levelId || currentEnrollment.currentLevelOrder === null) {
          promotionStatus = "pending";
          promotionReason = "No current academic level is assigned; academic staff must complete the placement.";
        } else {
          const departmentFilter = currentEnrollment.departmentId
            ? eq(levels.departmentId, currentEnrollment.departmentId)
            : isNull(levels.departmentId);
          const [nextLevel] = await tx.select({ id: levels.id, name: levels.name }).from(levels)
            .where(and(departmentFilter, gt(levels.order, currentEnrollment.currentLevelOrder)))
            .orderBy(asc(levels.order)).limit(1);
          const candidates = nextLevel
            ? await tx.select({
                id: classes.id,
                name: classes.name,
                capacity: classes.capacity,
                studentCount: count(enrolments.id),
              }).from(classes)
                .leftJoin(enrolments, and(eq(enrolments.classId, classes.id), eq(enrolments.status, "active")))
                .where(and(
                  eq(classes.levelId, nextLevel.id),
                  currentEnrollment.programmeId ? eq(classes.programmeId, currentEnrollment.programmeId) : isNull(classes.programmeId),
                  currentEnrollment.departmentId ? eq(classes.departmentId, currentEnrollment.departmentId) : isNull(classes.departmentId),
                  isNull(classes.deletedAt),
                ))
                .groupBy(classes.id)
                .orderBy(asc(classes.name))
            : [];
          const target = candidates.find((candidate: { capacity: number | null; studentCount: number | bigint }) => candidate.capacity === null || Number(candidate.studentCount) < candidate.capacity);
          if (target) {
            nextClassId = target.id;
            promotionStatus = "promoted";
            promotionReason = `Passed the final examination with ${pending.score}%; advanced to ${target.name}.`;
            promotedAt = publishedAt;
          } else {
            if (!nextLevel) {
              promotionStatus = "completed";
              promotionReason = `Passed the final configured level (${currentEnrollment.currentLevelName ?? currentEnrollment.currentLevelCode}). Course completion recorded.`;
              completedFinalClassId = currentEnrollment.classId;
            } else {
              promotionStatus = "pending";
              promotionReason = "No available class is configured at the next level.";
            }
          }
        }
      } else {
        promotionStatus = "pending";
        promotionReason = "No class is attached to this result; academic staff must review progression.";
      }
    }

    const [updated] = await tx.update(results).set({
      published: true,
      publishedAt,
      promotionStatus,
      promotionReason,
      promotionReviewedBy: actor.id,
      promotedAt,
    }).where(and(eq(results.id, resultId), eq(results.published, false))).returning({ id: results.id });
    if (!updated) throw new Error("RESULT_ALREADY_PUBLISHED");
    if (nextClassId && previousClassId && enrollmentId && pending.studentId) {
      await tx.update(enrolments).set({ status: "completed" }).where(eq(enrolments.id, enrollmentId));
      const [existingTargetEnrollment] = await tx.select({ id: enrolments.id, status: enrolments.status }).from(enrolments)
        .where(and(eq(enrolments.studentId, pending.studentId), eq(enrolments.classId, nextClassId))).limit(1);
      if (!existingTargetEnrollment) {
        await tx.insert(enrolments).values({ studentId: pending.studentId, classId: nextClassId, status: "active" });
      } else if (existingTargetEnrollment.status !== "active") {
        await tx.update(enrolments).set({ status: "active", enrolledAt: publishedAt }).where(eq(enrolments.id, existingTargetEnrollment.id));
      }
      const [sourceEnrollment] = await tx.select({ levelId: classes.levelId, levelName: levels.name, levelCode: levels.code })
        .from(classes).leftJoin(levels, eq(classes.levelId, levels.id)).where(eq(classes.id, previousClassId)).limit(1);
      const [targetEnrollment] = await tx.select({ levelId: classes.levelId, levelName: levels.name, programmeId: classes.programmeId })
        .from(classes).leftJoin(levels, eq(classes.levelId, levels.id)).where(eq(classes.id, nextClassId)).limit(1);
      if (sourceEnrollment?.levelId && targetEnrollment?.levelId) {
        const outstandingSchedules = await tx.select({
          id: feeSchedules.id, amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency,
          dueDate: feeSchedules.dueDate, status: feeSchedules.status, feeStructureId: feeSchedules.feeStructureId,
        }).from(feeSchedules).leftJoin(feeStructures, eq(feeSchedules.feeStructureId, feeStructures.id)).where(and(
          eq(feeSchedules.studentId, pending.studentId),
          or(eq(feeStructures.levelId, sourceEnrollment.levelId), isNull(feeSchedules.feeStructureId)),
          sql`${feeSchedules.amount} > ${feeSchedules.paid}`,
        ));
        for (const schedule of outstandingSchedules) {
          const carriedAmount = Math.max(0, Number(schedule.amount) - Number(schedule.paid));
          if (!carriedAmount) continue;
          const [carriedStructure] = await tx.insert(feeStructures).values({
            levelId: targetEnrollment.levelId,
            programmeId: targetEnrollment.programmeId,
            name: `Balance carried forward from ${sourceEnrollment.levelCode ?? sourceEnrollment.levelName ?? "previous level"}`,
            amount: carriedAmount,
            currency: schedule.currency,
          }).returning({ id: feeStructures.id });
          await tx.update(feeSchedules).set({
            feeStructureId: carriedStructure.id,
            amount: carriedAmount,
            paid: 0,
            status: "unpaid",
          }).where(eq(feeSchedules.id, schedule.id));
          await tx.insert(auditLogs).values({
            actorId: actor.id, action: "carry_fee_balance_to_promoted_level", entityType: "fee_schedule", entityId: schedule.id,
            before: { amount: schedule.amount, paid: schedule.paid, currency: schedule.currency, feeStructureId: schedule.feeStructureId, status: schedule.status },
            after: { amount: carriedAmount, paid: 0, currency: schedule.currency, levelId: targetEnrollment.levelId, levelName: targetEnrollment.levelName, carriedFrom: sourceEnrollment.levelName },
          });
        }
      }
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "auto_promote_student",
        entityType: "user",
        entityId: pending.studentId,
        before: { classId: previousClassId },
        after: { classId: nextClassId, examId: pending.examId, score: pending.score },
      });
    }
    if (completedFinalClassId && enrollmentId) {
      await tx.update(enrolments).set({ status: "completed" }).where(and(eq(enrolments.id, enrollmentId), eq(enrolments.status, "active")));
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "complete_final_language_level",
        entityType: "user",
        entityId: pending.studentId!,
        after: { classId: completedFinalClassId, examId: pending.examId, score: pending.score, promotionStatus: "completed" },
      });
    }
    await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "publish_reviewed_result",
      entityType: "result",
      entityId: resultId,
      after: { studentId: pending.studentId, examId: pending.examId, score: pending.score, classId: pending.classId, promotionStatus, promotionReason, publishedAt: publishedAt.toISOString() },
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
  });

  return NextResponse.json({ ok: true, resultId, publishedAt: publishedAt.toISOString() });
}
