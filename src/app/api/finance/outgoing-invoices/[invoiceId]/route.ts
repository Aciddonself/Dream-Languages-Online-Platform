import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { outgoingInvoices } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createDlaDigitalStampJpeg, createTextPdf, readDlaLogoJpeg } from "@/lib/pdf";

export const runtime = "nodejs";
export async function GET(_request: Request, { params }: { params: Promise<{ invoiceId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin", "finance"].includes(actor.role)) return NextResponse.json({ error: "Finance access required" }, { status: 403 });
  const { invoiceId } = await params;
  const [invoice] = await db.select().from(outgoingInvoices).where(eq(outgoingInvoices.id, invoiceId)).limit(1);
  if (!invoice) return NextResponse.json({ error: "Outgoing payment record not found" }, { status: 404 });
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Africa/Kampala" }).format(invoice.paidAt);
  const dateParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(invoice.paidAt);
  const dateValues = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  const dateIso = `${dateValues.year}-${dateValues.month}-${dateValues.day}`;
  const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "Africa/Kampala", timeZoneName: "short" }).format(invoice.paidAt);
  const logoJpeg = await readDlaLogoJpeg();
  const pdf = createTextPdf("DLA OUTGOING PAYMENT RECEIPT", [
    "Dream Languages And Adult Literacy Uganda Limited",
    `Payment receipt / invoice number: ${invoice.invoiceNumber}`,
    `Payment date and time: ${date} · ${time}`,
    "",
    "PAYEE DETAILS",
    `Paid to: ${invoice.recipientName}`,
    `Email: ${invoice.recipientEmail ?? "Not supplied"}`,
    `Phone: ${invoice.recipientPhone ?? "Not supplied"}`,
    "",
    "PAYMENT DETAILS",
    `Purpose: ${invoice.purpose}`,
    `Amount paid: ${invoice.currency} ${Number(invoice.amount).toLocaleString("en-UG")}`,
    `Payment reference: ${invoice.paymentReference ?? "Not supplied"}`,
    "Payment status: PAID",
    "",
    "This document confirms a payment recorded by Dream Languages Uganda Finance.",
    "Keep this receipt for the school’s financial records.",
  ], undefined, {
    stamperName: ([actor.firstName, actor.lastName].filter(Boolean).join(" ") || actor.displayName || actor.email).replace(/\s+Taban\s*$/i, ""),
    stamperTitle: actor.role === "finance" ? "Finance" : actor.role === "super_admin" ? "Super Admin" : "Administrator",
    date: date,
    logoJpeg,
    sealJpeg: await createDlaDigitalStampJpeg(dateIso, logoJpeg),
  });
  return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${invoice.invoiceNumber}-receipt.pdf"`, "Cache-Control": "private, no-store" } });
}
