import { NextResponse } from "next/server";
import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, departments, feeSchedules, feeStructures, levels, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
const schema = z.object({
  studentId: z.string().uuid(),
  scheduleId: z.string().uuid().optional(),
  levelId: z.string().uuid(),
  amount: z.number().int().positive().max(100_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3,8}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
}).strict();

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["finance", "admin", "super_admin"].includes(actor.role)) return NextResponse.json({ error: "Finance or administrator access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  let outcome: { error: string; status: number } | { ok: true; scheduleId: string };
  try {
  outcome = await db.transaction(async (tx: any) => {
    const [student] = await tx.select({
      id: users.id, name: users.displayName, firstName: users.firstName, lastName: users.lastName,
      registrationNumber: users.registrationNumber, departmentId: users.departmentId, departmentName: departments.name,
      role: users.role, status: users.status,
    }).from(users).leftJoin(departments, eq(users.departmentId, departments.id))
      // This is a read-only student lookup. PostgreSQL cannot lock the nullable
      // side of a LEFT JOIN with FOR UPDATE.
      .where(and(eq(users.id, input.studentId), eq(users.role, "student"), isNull(users.deletedAt))).limit(1);
    if (!student || !["active", "registered"].includes(student.status)) return { error: "Active or registered student account not found.", status: 404 as const };
    if (!student.departmentId) return { error: "Assign the student to a language department before setting fees.", status: 409 as const };
    // Serialize fee assignments per student so two quick submissions cannot create duplicates.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, student.id)).for("update").limit(1);
    const [level] = await tx.select({ id: levels.id, code: levels.code, name: levels.name, departmentId: levels.departmentId }).from(levels).where(eq(levels.id, input.levelId)).limit(1);
    if (!level) return { error: "Choose a valid language level.", status: 400 as const };
    const [classLevel] = await tx.select({ programmeId: classes.programmeId, termId: classes.termId }).from(classes)
      .innerJoin(departments, eq(classes.departmentId, departments.id))
      .where(and(eq(classes.departmentId, student.departmentId), eq(classes.levelId, input.levelId), isNull(classes.deletedAt), isNull(departments.deletedAt), eq(departments.isLanguage, true))).limit(1);
    if (!classLevel && level.departmentId !== student.departmentId) return { error: "This level is not available in the student’s language department.", status: 409 as const };
    const [existing] = input.scheduleId ? await tx.select().from(feeSchedules)
      .where(eq(feeSchedules.id, input.scheduleId)).for("update").limit(1) : [];
    if (input.scheduleId && !existing) return { error: "Fee schedule not found.", status: 404 as const };
    if (existing && existing.studentId !== student.id && existing.paid > 0) {
      return { error: "This fee schedule already has payments. Its student cannot be changed; contact the finance administrator to correct the payment ledger.", status: 409 as const };
    }
    const [existingStructure] = existing?.feeStructureId ? await tx.select({ levelId: feeStructures.levelId })
      .from(feeStructures).where(eq(feeStructures.id, existing.feeStructureId)).limit(1) : [];
    if (existing && existing.paid > 0 && existingStructure?.levelId !== level.id) {
      return {
        error: "This fee schedule has payments recorded for a different level. Keep it with that level and use Assign fees to create a separate schedule for the student’s current level. Previous-level payments will not reduce the new level’s fees.",
        status: 409 as const,
      };
    }
    const sameTerm = classLevel?.termId ? eq(feeStructures.termId, classLevel.termId) : isNull(feeStructures.termId);
    const duplicateConditions = [
      eq(feeSchedules.studentId, student.id),
      eq(feeStructures.levelId, level.id),
      sameTerm,
      existing ? ne(feeSchedules.id, existing.id) : undefined,
    ].filter(Boolean);
    const [duplicate] = await tx.select({ id: feeSchedules.id }).from(feeSchedules)
      .innerJoin(feeStructures, eq(feeSchedules.feeStructureId, feeStructures.id))
      .where(and(...duplicateConditions)).limit(1);
    if (duplicate) return {
      error: "This student already has a fee schedule for this level and term. Open that schedule and use Save fee edits to correct the amount instead of assigning the fees again.",
      existingScheduleId: duplicate.id,
      status: 409 as const,
    };
    const paid = existing?.paid ?? 0;
    if (input.amount < paid) return { error: "Total fees due cannot be less than the amount already paid.", status: 409 as const };
    if (existing && paid > 0 && existing.currency !== input.currency) return { error: "Currency cannot be changed after payments have been applied.", status: 409 as const };
    const studentName = student.name || [student.firstName, student.lastName].filter(Boolean).join(" ") || student.registrationNumber || "Student";
    const structureName = "Manual fee: " + studentName + " · " + level.code;
    let [structure] = existing?.feeStructureId ? await tx.select().from(feeStructures).where(eq(feeStructures.id, existing.feeStructureId)).limit(1) : [];
    if (structure && existing) {
      const [otherSchedule] = await tx.select({ id: feeSchedules.id }).from(feeSchedules)
        .where(and(eq(feeSchedules.feeStructureId, structure.id), ne(feeSchedules.id, existing.id))).limit(1);
      if (otherSchedule) structure = undefined;
    }
    if (structure && existing) {
      await tx.update(feeStructures).set({ name: structureName, amount: input.amount, currency: input.currency, programmeId: classLevel?.programmeId ?? null, levelId: level.id, termId: classLevel?.termId ?? null }).where(eq(feeStructures.id, structure.id));
    } else {
      [structure] = await tx.insert(feeStructures).values({ name: structureName, amount: input.amount, currency: input.currency, programmeId: classLevel?.programmeId ?? null, levelId: level.id, termId: classLevel?.termId ?? null }).returning();
    }
    const scheduleValues = {
      feeStructureId: structure.id, amount: input.amount, currency: input.currency, dueDate: input.dueDate || null,
      status: paid >= input.amount ? "paid" : paid > 0 ? "partial" : "unpaid",
    };
    let scheduleId = existing?.id;
    if (existing) await tx.update(feeSchedules).set({ ...scheduleValues, studentId: student.id }).where(eq(feeSchedules.id, existing.id));
    else {
      const [created] = await tx.insert(feeSchedules).values({ studentId: student.id, ...scheduleValues, paid: 0 }).returning({ id: feeSchedules.id });
      scheduleId = created.id;
    }
    await tx.insert(auditLogs).values({
      actorId: actor.id, action: existing ? "edit_student_fee_schedule" : "create_student_fee_schedule",
      entityType: "fee_schedule", entityId: scheduleId,
      before: existing ? { studentId: existing.studentId, feeStructureId: existing.feeStructureId, amount: existing.amount, paid: existing.paid, currency: existing.currency, dueDate: existing.dueDate } : undefined,
      after: { studentId: student.id, departmentId: student.departmentId, levelId: level.id, levelCode: level.code, amount: input.amount, paid, currency: input.currency, dueDate: input.dueDate || null },
    });
    return { ok: true as const, scheduleId };
  });
  } catch (error) {
    const reference = crypto.randomUUID();
    console.error("Student fee schedule save failed", { reference, error });
    return NextResponse.json({ error: "Could not save this fee schedule. Please try again or share reference " + reference + " with support.", reference }, { status: 500 });
  }
  if ("error" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome, { status: 201 });
}

export async function DELETE(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["finance", "admin", "super_admin"].includes(actor.role)) return NextResponse.json({ error: "Finance or administrator access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = z.object({ scheduleId: z.string().uuid() }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid fee schedule." }, { status: 400 });

  try {
    const result = await db.transaction(async (tx: any) => {
      const [schedule] = await tx.select().from(feeSchedules)
        .where(eq(feeSchedules.id, parsed.data.scheduleId)).for("update").limit(1);
      if (!schedule) return { error: "Fee schedule not found.", status: 404 as const };
      if (schedule.paid > 0) return {
        error: "This schedule has recorded payments and cannot be deleted. Edit the fees or contact Finance to review the payment ledger.",
        status: 409 as const,
      };

      await tx.insert(auditLogs).values({
        actorId: actor.id,
        action: "delete_unpaid_fee_schedule",
        entityType: "fee_schedule",
        entityId: schedule.id,
        before: { studentId: schedule.studentId, feeStructureId: schedule.feeStructureId, amount: schedule.amount, paid: schedule.paid, currency: schedule.currency, dueDate: schedule.dueDate, status: schedule.status },
        after: { deleted: true },
      });
      await tx.delete(feeSchedules).where(eq(feeSchedules.id, schedule.id));

      if (schedule.feeStructureId) {
        const [otherSchedule] = await tx.select({ id: feeSchedules.id }).from(feeSchedules)
          .where(eq(feeSchedules.feeStructureId, schedule.feeStructureId)).limit(1);
        if (!otherSchedule) await tx.delete(feeStructures).where(eq(feeStructures.id, schedule.feeStructureId));
      }
      return { ok: true as const };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch (error) {
    const reference = crypto.randomUUID();
    console.error("Fee schedule deletion failed", { reference, error });
    return NextResponse.json({ error: "Could not delete this fee schedule. Share reference " + reference + " with support.", reference }, { status: 500 });
  }
}
