import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, gte, ne, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { enrolments, feeSchedules, notifications, payments, schoolHolidays, timetableSessions, users } from "@/db/schema";
import { createTextPdf } from "@/lib/pdf";
import { sendEmail } from "@/lib/email";
import { formatSchoolDateTime } from "@/lib/school-time";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.trim().length < 32) return NextResponse.json({ error: "CRON_SECRET must be configured with at least 32 characters" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  let sentCount = 0;
  let failedCount = 0;
  let portalReminders = 0;
  const emailConfigured = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);

  const schoolDateParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const today = `${schoolDateParts.find((part) => part.type === "year")?.value}-${schoolDateParts.find((part) => part.type === "month")?.value}-${schoolDateParts.find((part) => part.type === "day")?.value}`;
  const holidayReminderThrough = new Date(`${today}T00:00:00.000Z`);
  holidayReminderThrough.setUTCDate(holidayReminderThrough.getUTCDate() + 7);
  const holidayThroughDate = holidayReminderThrough.toISOString().slice(0, 10);
  const upcomingHolidays = await db.select().from(schoolHolidays).where(and(eq(schoolHolidays.status, "approved"), gte(schoolHolidays.startsOn, today), lte(schoolHolidays.startsOn, holidayThroughDate))).limit(100);
  const activeUsers = await db.select({ id: users.id }).from(users).where(and(inArray(users.status, ["active", "registered"]), isNull(users.deletedAt), ne(users.role, "applicant")));
  let holidayNotifications = 0;
  for (const holiday of upcomingHolidays) {
    const title = `Upcoming holiday: ${holiday.title} · ${holiday.startsOn}`;
    const existing = activeUsers.length ? await db.select({ userId: notifications.userId }).from(notifications).where(and(eq(notifications.title, title), inArray(notifications.userId, activeUsers.map((item) => item.id)))) : [];
    const notified = new Set(existing.map((item) => item.userId));
    const recipients = activeUsers.filter((item) => !notified.has(item.id));
    const dateText = holiday.endsOn && holiday.endsOn !== holiday.startsOn ? `${holiday.startsOn} to ${holiday.endsOn}` : holiday.startsOn;
    for (let offset = 0; offset < recipients.length; offset += 1000) {
      const batch = recipients.slice(offset, offset + 1000);
      await db.insert(notifications).values(batch.map((recipient) => ({ userId: recipient.id, title, body: `${holiday.category === "public_holiday" ? "Public holiday" : "School holiday"} is coming on ${dateText}.${holiday.details ? ` ${holiday.details}` : ""}` })));
      holidayNotifications += batch.length;
    }
  }
  const dueSchedules = await db.select({ id: feeSchedules.id, studentId: feeSchedules.studentId, amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency, dueDate: feeSchedules.dueDate })
    .from(feeSchedules).where(sql`${feeSchedules.paid} < ${feeSchedules.amount} and ${feeSchedules.dueDate} is not null`);
  const dueGroups = new Map<string, { studentId: string; dueDate: string; currency: string; balance: number }>();
  for (const fee of dueSchedules) {
    if (!fee.studentId || !fee.dueDate) continue;
    const dueDate = String(fee.dueDate).slice(0, 10);
    const key = `${fee.studentId}:${dueDate}:${fee.currency}`;
    const group = dueGroups.get(key) ?? { studentId: fee.studentId, dueDate, currency: fee.currency, balance: 0 };
    group.balance += Math.max(0, fee.amount - fee.paid);
    dueGroups.set(key, group);
  }
  for (const fee of dueGroups.values()) {
    const { studentId, dueDate } = fee;
    const dueUtc = new Date(`${dueDate}T00:00:00.000Z`);
    const reminderDays = Math.round((dueUtc.getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) / 86_400_000);
    const milestone = reminderDays === 5 ? "before-due" : reminderDays === -2 ? "grace-ends" : null;
    if (!milestone) continue;
    const title = milestone === "before-due" ? `Fee reminder · 5 days before due · ${dueDate} · ${fee.currency}` : `Fee reminder · grace ends today · ${dueDate} · ${fee.currency}`;
    const [alreadySent] = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, studentId), eq(notifications.title, title))).limit(1);
    if (alreadySent) continue;
    const body = milestone === "before-due"
      ? `${fee.currency} ${fee.balance.toLocaleString()} remains due on ${dueDate}. Your classes and learning materials remain available while you pay.`
      : `${fee.currency} ${fee.balance.toLocaleString()} remains unpaid for the ${dueDate} due date. Today is the final day of the two day grace period. If payment remains outstanding after today, learning access will pause. If you need more time, submit a reason in Fees and request temporary access from an administrator.`;
    await db.insert(notifications).values({ userId: studentId, title, body });
  }

  // Railway runs this endpoint on a five-minute schedule. Portal reminders still work without email delivery.
  for (const minutes of [60, 30, 10]) {
    const target = new Date(now.getTime() + minutes * 60_000);
    // Railway scheduled services run at five-minute intervals. This idempotent
    // window catches reminders since the previous run without duplicate mail.
    const windowStart = new Date(target.getTime() - 5 * 60_000);
    const sessions = await db.select({
      id: timetableSessions.id,
      title: timetableSessions.title,
      startsAt: timetableSessions.startsAt,
      endsAt: timetableSessions.endsAt,
      classId: timetableSessions.classId,
      teacherId: timetableSessions.teacherId,
      room: timetableSessions.room,
      deliveryMode: timetableSessions.deliveryMode,
      meetUrl: timetableSessions.meetUrl,
    }).from(timetableSessions).where(and(isNotNull(timetableSessions.classId), gte(timetableSessions.startsAt, windowStart), lte(timetableSessions.startsAt, target), eq(timetableSessions.publicationStatus, "published")));
    for (const session of sessions) {
      const recipients = session.classId
        ? await db.select({ id: users.id, email: users.email, name: users.displayName }).from(enrolments)
            .innerJoin(users, eq(users.id, enrolments.studentId))
            .where(and(eq(enrolments.status, "active"), eq(enrolments.classId, session.classId), eq(users.role, "student")))
        : [] as Array<{ id: string; email: string; name: string | null }>;
      const teacher = session.teacherId
        ? (await db.select({ id: users.id, email: users.email, name: users.displayName }).from(users).where(eq(users.id, session.teacherId)).limit(1))[0]
        : undefined;
      const sessionRecipients = [...recipients, ...(teacher ? [teacher] : [])];
      for (const recipient of sessionRecipients) {
        const interval = minutes === 60 ? "1 hour" : String(minutes) + " minutes";
        const title = "Class reminder: " + session.title + " begins in " + interval;
        const modeText = session.deliveryMode === "online" ? "Online class" : "Physical class";
        const body = modeText + " begins at " + formatSchoolDateTime(session.startsAt) + " (East Africa Time). "
          + (session.room ? (session.deliveryMode === "online" ? "Platform: " : "Location: ") + session.room + ". " : "")
          + (session.deliveryMode === "online" ? session.meetUrl ? "Open your portal timetable to join Google Meet." : "The Google Meet link will appear in your timetable when it is ready." : "Open your portal timetable for the class location.");
        const [alreadyNotified] = await db.select({ id: notifications.id }).from(notifications)
          .where(and(eq(notifications.userId, recipient.id), eq(notifications.title, title), eq(notifications.body, body))).limit(1);
        if (!alreadyNotified) {
          await db.insert(notifications).values({ userId: recipient.id, title, body });
          portalReminders++;
        }
        if (emailConfigured) {
          const result = await sendEmail({
            to: recipient.email,
            subject: title,
            html: "<p>Hello " + (recipient.name ?? "there") + ",</p><p><strong>" + session.title + "</strong> begins in " + interval + ", at " + formatSchoolDateTime(session.startsAt) + " (East Africa Time).</p><p>" + body + "</p><p>Dream Languages Uganda</p>",
            dedupeKey: "class-reminder:" + session.id + ":" + recipient.id + ":" + minutes,
          });
          if (result.sent) sentCount++;
          else failedCount++;
        }
      }
    }
  }

  if (emailConfigured && now.getUTCDate() === 1 && now.getUTCHours() === 3 && now.getUTCMinutes() < 5) {
    const month = now.toISOString().slice(0, 7);
    const eligibleStudents = await db.select({
      id: users.id,
      email: users.email,
      name: users.displayName,
      registrationNumber: users.registrationNumber,
      createdAt: users.createdAt,
    }).from(users).where(and(
      eq(users.role, "student"),
      inArray(users.status, ["registered", "active"]),
      lt(users.createdAt, new Date(now.getTime() - 30 * 24 * 60 * 60_000)),
    ));
    for (const student of eligibleStudents) {
      const [schedule, verifiedPayments]: [
        Array<{ amount: number; paid: number; currency: string | null; dueDate: Date | null }>,
        Array<{ amount: number; currency: string | null; reference: string | null; createdAt: Date }>,
      ] = await Promise.all([
        db.select({ amount: feeSchedules.amount, paid: feeSchedules.paid, currency: feeSchedules.currency, dueDate: feeSchedules.dueDate }).from(feeSchedules).where(eq(feeSchedules.studentId, student.id)).orderBy(asc(feeSchedules.dueDate)),
        db.select({ amount: payments.amount, currency: payments.currency, reference: payments.reference, createdAt: payments.createdAt }).from(payments).where(and(eq(payments.studentId, student.id), eq(payments.status, "verified"))).orderBy(asc(payments.createdAt)),
      ]);
      const currencies = [...new Set([...schedule.map((item: { currency: string | null }) => item.currency), ...verifiedPayments.map((payment: { currency: string | null }) => payment.currency)])].filter((currency): currency is string => Boolean(currency));
      const balances = currencies.map((currency) => {
        const currencySchedule = schedule.filter((item: { currency: string | null }) => item.currency === currency);
        const currencyPayments = verifiedPayments.filter((payment: { currency: string | null }) => payment.currency === currency);
        return {
          currency,
          due: currencySchedule.reduce((sum: number, item: { amount: number }) => sum + item.amount, 0),
          paid: currencySchedule.reduce((sum: number, item: { paid: number }) => sum + item.paid, 0),
          balance: currencySchedule.reduce((sum: number, item: { amount: number; paid: number }) => sum + Math.max(0, item.amount - item.paid), 0),
          verifiedPayments: currencyPayments.reduce((sum: number, payment: { amount: number }) => sum + payment.amount, 0),
        };
      });
      const lines = [
        "Dream Languages Uganda",
        `Student: ${student.name ?? "Student"}`,
        `Registration number: ${student.registrationNumber ?? "Not assigned"}`,
        `Statement period: ${month}`,
        "",
        "Fee schedule:",
        ...(schedule.length ? schedule.map((item) => `Due ${item.dueDate ?? "date pending"} | ${item.currency} ${item.amount.toLocaleString()} | Paid credit ${item.currency} ${item.paid.toLocaleString()} | Remaining ${item.currency} ${Math.max(0, item.amount - item.paid).toLocaleString()}`) : ["No fee schedule is recorded. Contact the finance office to confirm your fees."]),
        "",
        ...balances.map((item: { currency: string | null; due: number; paid: number; verifiedPayments: number; balance: number }) => `${item.currency ?? "USD"} fees: ${item.due.toLocaleString()} | scheduled credits: ${item.paid.toLocaleString()} | verified payments: ${item.verifiedPayments.toLocaleString()} | balance: ${item.balance.toLocaleString()}`),
        "Verified payment history:",
        ...verifiedPayments.map((payment: { createdAt: Date; currency: string | null; amount: number; reference: string | null }) => `${payment.createdAt.toISOString().slice(0, 10)} | ${payment.currency ?? "USD"} ${payment.amount.toLocaleString()}${payment.reference ? ` | Ref ${payment.reference}` : ""}`),
        "",
        "For questions about your account, contact the school finance office.",
      ];
      const statement = createTextPdf("Dream Languages Uganda Monthly Fee Statement", lines);
      const result = await sendEmail({
        to: student.email,
        subject: `Your Dream Languages Uganda fee statement for ${month}`,
        html: `<p>Hello ${student.name ?? "Student"},</p><p>Your monthly fee statement is attached. It lists your verified payments and current scheduled fee balance.</p><p>Dream Languages Uganda</p>`,
        dedupeKey: `monthly-fee-statement:${student.id}:${month}`,
        attachments: [{ filename: `dla-fee-statement-${month}.pdf`, content: statement, contentType: "application/pdf" }],
      });
      if (result.sent) sentCount++;
      else failedCount++;
    }
  }
  return NextResponse.json({ ok: failedCount === 0, sentCount, failedCount, portalReminders, holidayNotifications, emailConfigured });
}
