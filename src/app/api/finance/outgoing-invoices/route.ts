import { randomUUID } from "node:crypto";
import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, outgoingInvoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const roles = ["admin", "super_admin", "finance"];
const schema = z.object({
  recipientName: z.string().trim().min(2).max(180),
  recipientEmail: z.union([z.string().trim().email().max(255), z.literal("")]).optional(),
  recipientPhone: z.string().trim().max(40).optional(),
  purpose: z.string().trim().min(3).max(1000),
  amount: z.number().int().positive().max(2_000_000_000),
  currency: z.enum(["UGX", "USD", "EUR", "GBP"]).default("UGX"),
  paymentReference: z.string().trim().max(160).optional(),
  paidAt: z.string().trim().optional(),
}).strict();

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!roles.includes(actor.role)) return NextResponse.json({ error: "Finance access required" }, { status: 403 });
  const rows = await db.select().from(outgoingInvoices).orderBy(desc(outgoingInvoices.paidAt)).limit(250);
  return NextResponse.json({ invoices: rows });
}

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!roles.includes(actor.role)) return NextResponse.json({ error: "Finance access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const paidAt = parsed.data.paidAt ? new Date(parsed.data.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) return NextResponse.json({ error: "Enter a valid payment date." }, { status: 400 });
  const now = new Date();
  const invoiceNumber = `DLA-OUT-${now.getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const [row] = await db.insert(outgoingInvoices).values({
    invoiceNumber,
    recipientName: parsed.data.recipientName,
    recipientEmail: parsed.data.recipientEmail || null,
    recipientPhone: parsed.data.recipientPhone || null,
    purpose: parsed.data.purpose,
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    paymentReference: parsed.data.paymentReference || null,
    paidAt,
    recordedBy: actor.id,
  }).returning();
  await db.insert(auditLogs).values({ actorId: actor.id, action: "record_outgoing_payment", entityType: "outgoing_invoice", entityId: row.id, after: { invoiceNumber, recipientName: row.recipientName, purpose: row.purpose, amount: row.amount, currency: row.currency, paidAt: row.paidAt.toISOString() } });
  return NextResponse.json({ ok: true, invoice: row, message: "Paid invoice recorded. Download its payment receipt." }, { status: 201 });
}
