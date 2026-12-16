import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, feeDelayRequests, feeSchedules, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { notifyOne } from "@/lib/notification-delivery";

export async function GET() {
  const student = await getCurrentUser();
  if (!student || student.role !== "student") return NextResponse.json({ error: "Student sign in required" }, { status: 401 });
  const [request] = await db.select().from(feeDelayRequests).where(eq(feeDelayRequests.studentId, student.id))
    .orderBy(desc(feeDelayRequests.createdAt)).limit(1);
  return NextResponse.json({ request: request ?? null });
}

export async function POST(request: Request) {
  const student = await getCurrentUser();
  if (!student || student.role !== "student") return NextResponse.json({ error: "Student sign in required" }, { status: 401 });
  let input: unknown;
  try { input = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = z.object({ reason: z.string().trim().min(10).max(1000) }).strict().safeParse(input);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const [balance] = await db.select({ amount: sql<number>`coalesce(sum(greatest(${feeSchedules.amount} - ${feeSchedules.paid}, 0)), 0)::int` })
    .from(feeSchedules).where(eq(feeSchedules.studentId, student.id));
  if (!Number(balance?.amount)) return NextResponse.json({ error: "There is no outstanding fee balance for this account." }, { status: 409 });
  const [existing] = await db.select({ id: feeDelayRequests.id }).from(feeDelayRequests)
    .where(and(eq(feeDelayRequests.studentId, student.id), eq(feeDelayRequests.status, "pending"))).limit(1);
  if (existing) return NextResponse.json({ error: "Your delay request is already awaiting an administrator's review." }, { status: 409 });
  const [created] = await db.insert(feeDelayRequests).values({ studentId: student.id, reason: parsed.data.reason }).returning({ id: feeDelayRequests.id });
  await db.insert(auditLogs).values({ actorId: student.id, action: "request_fee_delay_access", entityType: "fee_delay_request", entityId: created.id, after: { reason: parsed.data.reason } });
  const admins = await db.select({ id: users.id }).from(users).where(sql`${users.role} in ('admin', 'super_admin') and ${users.deletedAt} is null`);
  try { await Promise.all(admins.map((admin) => notifyOne(admin.id, "Fee delay request needs review", `${student.displayName || student.email} has requested a fee delay and provided a reason. Review the request in Finance → Student access.`))); }
  catch (error) { console.error("Fee delay request saved, but administrator notifications failed", error instanceof Error ? error.message : "unknown error"); }
  return NextResponse.json({ ok: true, requestId: created.id, status: "pending" }, { status: 201 });
}
