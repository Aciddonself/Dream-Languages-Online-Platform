import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { notifyOne } from "@/lib/notification-delivery";

export async function notifyPaymentReceiptReady(studentId: string, paymentId: string, receiptNumber: string) {
  try {
    const title = `Payment verified · Receipt ${receiptNumber} ready`;
    const [existing] = await db.select({ id: notifications.id }).from(notifications)
      .where(and(eq(notifications.userId, studentId), eq(notifications.title, title))).limit(1);
    if (existing) return;
    await notifyOne(studentId, title, `Your payment has been verified and applied to your fees. Your receipt is ready in Fees → Payment history. Download it here: /api/portal/documents/receipt/${paymentId}.`);
  } catch (error) {
    console.error("Verified payment receipt notification could not be delivered", error instanceof Error ? error.message : "unknown error");
  }
}
