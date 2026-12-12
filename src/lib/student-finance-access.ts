import { eq } from "drizzle-orm";
import { db } from "@/db";
import { feeSchedules, studentAccessOverrides } from "@/db/schema";

function kampalaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addCalendarDays(dateKey: string, days: number) {
  const value = new Date(`${dateKey}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export async function getStudentFinanceAccess(studentId: string) {
  const [fees, [override]] = await Promise.all([
    db.select({ amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency, dueDate: feeSchedules.dueDate })
      .from(feeSchedules).where(eq(feeSchedules.studentId, studentId)),
    db.select({ reason: studentAccessOverrides.reason, grantedAt: studentAccessOverrides.grantedAt })
      .from(studentAccessOverrides).where(eq(studentAccessOverrides.studentId, studentId)).limit(1),
  ]);
  const feesComplete = fees.length > 0 && fees.every((fee) => fee.paid >= fee.amount);
  const balances = new Map<string, number>();
  for (const fee of fees) balances.set(fee.currency, (balances.get(fee.currency) ?? 0) + Math.max(0, fee.amount - fee.paid));

  const today = kampalaDateKey();
  const overdueSchedules = fees.filter((fee) => fee.paid < fee.amount && fee.dueDate && today > addCalendarDays(fee.dueDate, 2));
  const pastGrace = overdueSchedules.length > 0;
  const hasOverride = Boolean(override);
  return {
    feesComplete,
    hasFeeSchedule: fees.length > 0,
    override: override ?? null,
    pastGrace,
    canLearn: fees.length === 0 || !pastGrace || hasOverride,
    canSitExams: feesComplete || hasOverride,
    balanceByCurrency: [...balances].map(([currency, amount]) => ({ currency, amount })),
  };
}
