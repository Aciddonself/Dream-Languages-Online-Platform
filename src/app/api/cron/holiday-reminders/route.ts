import { and, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { notifications, schoolHolidays, users } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { addCalendarDays, formatHolidayDate, getKampalaDate } from "@/lib/holiday-dates";
import { escapeHtml } from "@/lib/holiday-delivery";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.trim().length < 32) return NextResponse.json({ error: "CRON_SECRET must be configured with at least 32 characters" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const today = getKampalaDate();
  const reminderThrough = addCalendarDays(today, 14);
  const upcomingThrough = addCalendarDays(today, 7);
  const upcomingHolidays = await db.select().from(schoolHolidays).where(and(
    eq(schoolHolidays.status, "approved"),
    gte(schoolHolidays.startsOn, today),
    lte(schoolHolidays.startsOn, upcomingThrough),
  )).limit(100);
  const activeUsers = await db.select({ id: users.id }).from(users).where(and(
    inArray(users.status, ["active", "registered"]),
    isNull(users.deletedAt),
    ne(users.role, "applicant"),
  ));
  let upcomingHolidayNotifications = 0;
  for (const holiday of upcomingHolidays) {
    const title = `Upcoming holiday: ${holiday.title} · ${holiday.startsOn}`;
    const existing = activeUsers.length ? await db.select({ userId: notifications.userId }).from(notifications)
      .where(and(eq(notifications.title, title), inArray(notifications.userId, activeUsers.map((item) => item.id)))) : [];
    const alreadyNotified = new Set(existing.map((item) => item.userId));
    const freshUsers = activeUsers.filter((recipient) => !alreadyNotified.has(recipient.id));
    const date = holiday.endsOn && holiday.endsOn !== holiday.startsOn
      ? `${formatHolidayDate(holiday.startsOn)} to ${formatHolidayDate(holiday.endsOn)}`
      : formatHolidayDate(holiday.startsOn);
    for (let offset = 0; offset < freshUsers.length; offset += 1000) {
      const batch = freshUsers.slice(offset, offset + 1000);
      await db.insert(notifications).values(batch.map((recipient) => ({
        userId: recipient.id,
        title,
        body: `${holiday.category === "public_holiday" ? "Public holiday" : "School holiday"} is coming on ${date}.${holiday.details ? ` ${holiday.details}` : ""}`,
      })));
      upcomingHolidayNotifications += batch.length;
    }
  }
  const pendingHolidays = await db.select().from(schoolHolidays).where(and(
    eq(schoolHolidays.status, "pending"),
    isNull(schoolHolidays.reminderSentAt),
    gte(schoolHolidays.startsOn, today),
    lte(schoolHolidays.startsOn, reminderThrough),
  )).limit(100);
  const staff = await db.select({ id: users.id, email: users.email, name: users.displayName })
    .from(users)
    .where(and(
      inArray(users.role, ["super_admin", "head_academics"]),
      inArray(users.status, ["active", "registered"]),
      isNull(users.deletedAt),
    ));

  let sentCount = 0;
  let failedCount = 0;
  let remindedHolidayCount = 0;
  for (const holiday of pendingHolidays) {
    const reminderBody = `${holiday.title} is scheduled for ${formatHolidayDate(holiday.startsOn)} and still needs approval before it is announced to students.`;
    const results = process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL ? await Promise.all(staff.map((recipient) => sendEmail({
      to: recipient.email,
      subject: `Approval reminder: upcoming holiday ${holiday.title}`,
      html: `<p>Hello ${escapeHtml(recipient.name ?? "School administrator")},</p><p><strong>${escapeHtml(holiday.title)}</strong> is scheduled for ${formatHolidayDate(holiday.startsOn)} and still needs approval before it is announced to students.</p><p>Please sign in to the administrator or Head of Academics portal and review Holiday approvals.</p>`,
      dedupeKey: `school-holiday-approval-reminder:${holiday.id}:${recipient.id}`,
    }))) : [];
    const allSent = results.every((result) => result.sent);
    sentCount += results.filter((result) => result.sent).length;
    failedCount += results.filter((result) => !result.sent).length;
    if (!allSent || staff.length === 0) continue;

    await db.transaction(async (tx) => {
      const [updated] = await tx.update(schoolHolidays).set({
        reminderSentAt: new Date(),
        updatedAt: new Date(),
      }).where(and(
        eq(schoolHolidays.id, holiday.id),
        isNull(schoolHolidays.reminderSentAt),
      )).returning({ id: schoolHolidays.id });
      if (updated) {
        await tx.insert(notifications).values(staff.map((recipient) => ({
          userId: recipient.id,
          title: `Holiday approval needed: ${holiday.title}`,
          body: reminderBody,
        })));
      }
    });
    remindedHolidayCount++;
  }

  return NextResponse.json({ ok: failedCount === 0, remindedHolidayCount, upcomingHolidayNotifications, sentCount, failedCount });
}
