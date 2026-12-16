import { and, asc, count, eq, gt, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, enrolments, exams, feeSchedules, feeStructures, levels, results } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";

const schema = z.object({
  improvementCondition: z.string().trim().min(8, "Explain the improvement condition.").max(1000),
}).strict();

export async function POST(request: Request, { params }: { params: Promise<{ resultId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin"].includes(actor.role)) {
    return NextResponse.json({ error: "Only an administrator can manually promote a student who failed." }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { resultId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resultId)) {
    return NextResponse.json({ error: "Invalid result ID" }, { status: 400 });
  }

  try {
    const outcome = await db.transaction(async (tx: any) => {
      const [failed] = await tx.select({
        id: results.id,
        studentId: results.studentId,
        examId: results.examId,
        classId: results.classId,
        score: results.score,
        promotionStatus: results.promotionStatus,
        published: results.published,
        assessmentType: exams.assessmentType,
      }).from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .where(eq(results.id, resultId)).limit(1);

      if (!failed) return { error: "Result not found", status: 404 as const };
      if (!failed.published || failed.assessmentType !== "final_exam" || failed.promotionStatus !== "not_eligible") {
        return { error: "Only a published failed final examination can be manually promoted.", status: 409 as const };
      }
      if (!failed.studentId || !failed.classId) return { error: "The result has no linked student class. Correct the placement before promoting.", status: 409 as const };

      const [current] = await tx.select({
        enrollmentId: enrolments.id,
        classId: classes.id,
        departmentId: classes.departmentId,
        programmeId: classes.programmeId,
        levelId: classes.levelId,
        levelOrder: levels.order,
        levelName: levels.name,
      }).from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(
          eq(enrolments.studentId, failed.studentId),
          eq(enrolments.classId, failed.classId),
          eq(enrolments.status, "active"),
        )).limit(1);
      if (!current?.levelId || current.levelOrder === null) {
        return { error: "The student is not actively enrolled in a configured level. Update the class placement first.", status: 409 as const };
      }

      const departmentFilter = current.departmentId ? eq(levels.departmentId, current.departmentId) : isNull(levels.departmentId);
      const [nextLevel] = await tx.select({ id: levels.id, name: levels.name, code: levels.code }).from(levels)
        .where(and(departmentFilter, gt(levels.order, current.levelOrder)))
        .orderBy(asc(levels.order)).limit(1);
      if (!nextLevel) return { error: "There is no higher configured level for this programme.", status: 409 as const };

      const candidates = await tx.select({
        id: classes.id,
        name: classes.name,
        capacity: classes.capacity,
        studentCount: count(enrolments.id),
      }).from(classes)
        .leftJoin(enrolments, and(eq(enrolments.classId, classes.id), eq(enrolments.status, "active")))
        .where(and(
          eq(classes.levelId, nextLevel.id),
          current.programmeId ? eq(classes.programmeId, current.programmeId) : isNull(classes.programmeId),
          current.departmentId ? eq(classes.departmentId, current.departmentId) : isNull(classes.departmentId),
          isNull(classes.deletedAt),
        ))
        .groupBy(classes.id)
        .orderBy(asc(classes.name));
      const target = candidates.find((candidate: { capacity: number | null; studentCount: number | bigint }) =>
        candidate.capacity === null || Number(candidate.studentCount) < candidate.capacity,
      );
      if (!target) return { error: `No available class is configured at ${nextLevel.name} (${nextLevel.code}). Add a class there before promoting.`, status: 409 as const };

      const [existingTargetEnrollment] = await tx.select({ id: enrolments.id, status: enrolments.status }).from(enrolments)
        .where(and(eq(enrolments.studentId, failed.studentId), eq(enrolments.classId, target.id))).limit(1);
      if (existingTargetEnrollment?.status === "active") {
        return { error: "The student is already actively enrolled in the next-level class.", status: 409 as const };
      }

      const promotedAt = new Date();
      const reason = `Admin approved promotion after a failed final examination. Improvement condition: ${parsed.data.improvementCondition}`;
      const [updated] = await tx.update(results).set({
        promotionStatus: "promoted",
        promotionReason: reason,
        promotionReviewedBy: actor.id,
        promotedAt,
      }).where(and(
        eq(results.id, resultId),
        eq(results.published, true),
        eq(results.promotionStatus, "not_eligible"),
      )).returning({ id: results.id });
      if (!updated) return { error: "This result has already been reviewed. Refresh the page and check its current status.", status: 409 as const };

      await tx.update(enrolments).set({ status: "completed" }).where(eq(enrolments.id, current.enrollmentId));
      if (existingTargetEnrollment) {
        await tx.update(enrolments).set({ status: "active", enrolledAt: promotedAt }).where(eq(enrolments.id, existingTargetEnrollment.id));
      } else {
        await tx.insert(enrolments).values({ studentId: failed.studentId, classId: target.id, status: "active" });
      }
      const balances = await tx.select({ id: feeSchedules.id, amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency, status: feeSchedules.status, feeStructureId: feeSchedules.feeStructureId })
        .from(feeSchedules).leftJoin(feeStructures, eq(feeSchedules.feeStructureId, feeStructures.id)).where(and(
          eq(feeSchedules.studentId, failed.studentId),
          or(eq(feeStructures.levelId, current.levelId), isNull(feeSchedules.feeStructureId)),
          sql`${feeSchedules.amount} > ${feeSchedules.paid}`,
        ));
      for (const schedule of balances) {
        const carriedAmount = Math.max(0, Number(schedule.amount) - Number(schedule.paid));
        if (!carriedAmount) continue;
        const [structure] = await tx.insert(feeStructures).values({
          levelId: nextLevel.id,
          programmeId: current.programmeId,
          name: `Balance carried forward from ${current.levelName ?? "previous level"}`,
          amount: carriedAmount,
          currency: schedule.currency,
        }).returning({ id: feeStructures.id });
        await tx.update(feeSchedules).set({ feeStructureId: structure.id, amount: carriedAmount, paid: 0, status: "unpaid" }).where(eq(feeSchedules.id, schedule.id));
        await tx.insert(auditLogs).values({
          actorId: actor.id, action: "carry_fee_balance_to_promoted_level", entityType: "fee_schedule", entityId: schedule.id,
          before: { amount: schedule.amount, paid: schedule.paid, currency: schedule.currency, feeStructureId: schedule.feeStructureId, status: schedule.status },
          after: { amount: carriedAmount, paid: 0, currency: schedule.currency, levelId: nextLevel.id, levelName: nextLevel.name, carriedFrom: current.levelName },
        });
      }
      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "manual_promote_failed_student",
        entityType: "user",
        entityId: failed.studentId,
        before: { classId: current.classId, levelId: current.levelId, score: failed.score },
        after: { classId: target.id, levelId: nextLevel.id, examId: failed.examId, score: failed.score, improvementCondition: parsed.data.improvementCondition },
        ip: clientIp(request),
        userAgent: request.headers.get("user-agent"),
      });
      return { studentId: failed.studentId, nextClass: target.name, improvementCondition: parsed.data.improvementCondition };
    });

    if ("error" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ ok: true, ...outcome, message: `Student promoted to ${outcome.nextClass}. The improvement condition was recorded.` });
  } catch (error) {
    console.error("Could not manually promote failed student:", error);
    return NextResponse.json({ error: "Promotion could not be saved. Refresh and try again." }, { status: 500 });
  }
}
