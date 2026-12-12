import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, feeDelayRequests, feeSchedules, studentAccessOverrides, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/rate-limit";
import { notifyOne } from "@/lib/notification-delivery";

function canManage(role: string) { return role === "admin" || role === "super_admin"; }

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canManage(actor.role)) return NextResponse.json({ error: "Administrator access required" }, { status: 403 });
  const students = await db.select({ id: users.id, name: users.displayName, firstName: users.firstName, lastName: users.lastName, email: users.email, registrationNumber: users.registrationNumber, status: users.status })
    .from(users).where(and(eq(users.role, "student"), isNull(users.deletedAt))).orderBy(desc(users.createdAt)).limit(500);
  const ids = students.map((student) => student.id);
  const [fees, overrides, requests] = await Promise.all([
    ids.length ? db.select({ studentId: feeSchedules.studentId, amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency, dueDate: feeSchedules.dueDate })
      .from(feeSchedules).where(inArray(feeSchedules.studentId, ids)) : Promise.resolve([]),
    ids.length ? db.select({ studentId: studentAccessOverrides.studentId, reason: studentAccessOverrides.reason, grantedAt: studentAccessOverrides.grantedAt })
      .from(studentAccessOverrides).where(inArray(studentAccessOverrides.studentId, ids)) : Promise.resolve([]),
    db.select({ id: feeDelayRequests.id, studentId: feeDelayRequests.studentId, reason: feeDelayRequests.reason, createdAt: feeDelayRequests.createdAt, fullName: users.displayName, firstName: users.firstName, lastName: users.lastName, email: users.email, registrationNumber: users.registrationNumber })
      .from(feeDelayRequests).innerJoin(users, eq(users.id, feeDelayRequests.studentId))
      .where(eq(feeDelayRequests.status, "pending")).orderBy(desc(feeDelayRequests.createdAt)),
  ]);
  return NextResponse.json({
    requests: requests.map((item) => ({ ...item, fullName: item.fullName || [item.firstName, item.lastName].filter(Boolean).join(" ") || item.email })),
    students: students.map((student) => {
      const studentFees = fees.filter((fee) => fee.studentId === student.id);
      const balance = new Map<string, number>();
      for (const fee of studentFees) balance.set(fee.currency, (balance.get(fee.currency) ?? 0) + Math.max(0, fee.amount - fee.paid));
      const override = overrides.find((item) => item.studentId === student.id) ?? null;
      return { ...student, fullName: student.name || [student.firstName, student.lastName].filter(Boolean).join(" ") || student.email, feesComplete: studentFees.length > 0 && studentFees.every((fee) => fee.paid >= fee.amount), hasFeeSchedule: studentFees.length > 0, balances: [...balance].map(([currency, amount]) => ({ currency, amount })), override };
    }),
  });
}

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!canManage(actor.role)) return NextResponse.json({ error: "Administrator access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = z.discriminatedUnion("action", [
    z.object({ action: z.literal("review_request"), requestId: z.string().uuid(), decision: z.enum(["approve", "reject"]), reviewNote: z.string().trim().max(500).optional() }).strict(),
    z.object({ action: z.literal("revoke"), studentId: z.string().uuid() }).strict(),
  ]).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const action = parsed.data;
  if (action.action === "review_request") {
    const result = await db.transaction(async (tx: any) => {
      const [delayRequest] = await tx.select().from(feeDelayRequests).where(and(eq(feeDelayRequests.id, action.requestId), eq(feeDelayRequests.status, "pending"))).for("update").limit(1);
      if (!delayRequest) return { error: "This request was already reviewed or no longer exists", status: 404 as const };
      if (!delayRequest.reason.trim()) return { error: "A student supplied reason is required before granting an exception", status: 409 as const };
      const now = new Date();
      await tx.update(feeDelayRequests).set({ status: action.decision === "approve" ? "approved" : "rejected", reviewedBy: actor.id, reviewedAt: now, reviewNote: action.reviewNote ?? null }).where(eq(feeDelayRequests.id, delayRequest.id));
      if (action.decision === "approve") {
        await tx.insert(studentAccessOverrides).values({ studentId: delayRequest.studentId, reason: delayRequest.reason, grantedBy: actor.id, grantedAt: now })
          .onConflictDoUpdate({ target: studentAccessOverrides.studentId, set: { reason: delayRequest.reason, grantedBy: actor.id, grantedAt: now } });
      }
      await tx.insert(auditLogs).values({ actorId: actor.id, action: action.decision === "approve" ? "approve_student_fee_delay" : "reject_student_fee_delay", entityType: "fee_delay_request", entityId: delayRequest.id, before: { status: "pending" }, after: { status: action.decision === "approve" ? "approved" : "rejected", reason: delayRequest.reason, reviewNote: action.reviewNote ?? null }, ip: clientIp(request), userAgent: request.headers.get("user-agent") });
      return { studentId: delayRequest.studentId, reason: delayRequest.reason };
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    try { await notifyOne(result.studentId, action.decision === "approve" ? "Fee delay request approved" : "Fee delay request declined", action.decision === "approve" ? `Your request was approved. You can continue using your learning portal. Reason recorded: ${result.reason}` : `Your request was declined.${action.reviewNote ? ` Administrator note: ${action.reviewNote}` : " Contact the school administration to discuss your account."}`); }
    catch (error) { console.error("Fee delay request reviewed, but student notification failed", error instanceof Error ? error.message : "unknown error"); }
    return NextResponse.json({ ok: true, decision: action.decision });
  }
  const [student] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, action.studentId), eq(users.role, "student"), isNull(users.deletedAt))).limit(1);
  if (!student) return NextResponse.json({ error: "Active student not found" }, { status: 404 });
  const [removed] = await db.delete(studentAccessOverrides).where(eq(studentAccessOverrides.studentId, student.id)).returning({ reason: studentAccessOverrides.reason });
  if (removed) await db.insert(auditLogs).values({ actorId: actor.id, action: "revoke_student_fee_access_exception", entityType: "user", entityId: student.id, before: { reason: removed.reason }, ip: clientIp(request), userAgent: request.headers.get("user-agent") });
  return NextResponse.json({ ok: true, revoked: Boolean(removed) });
}
