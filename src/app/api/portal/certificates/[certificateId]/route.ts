import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { certificates, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createCompletionCertificatePdf } from "@/lib/completion-certificate-pdf";
import { readDlaLogoJpeg } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const certificateIssuers = alias(users, "certificate_issuer");

export async function GET(request: Request, { params }: { params: Promise<{ certificateId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  const { certificateId } = await params;
  const [row] = await db.select({ certificate: certificates, student: users, issuerName: certificateIssuers.displayName })
    .from(certificates).innerJoin(users, eq(certificates.studentId, users.id)).leftJoin(certificateIssuers, eq(certificates.issuedBy, certificateIssuers.id))
    .where(eq(certificates.id, certificateId)).limit(1);
  if (!row || row.student.id !== user.id || !row.certificate.certificateNumber || !row.certificate.departmentName || !row.certificate.completedLevels?.length) {
    return NextResponse.json({ error: "Approved completion certificate not found." }, { status: 404 });
  }
  const verifyUrl = new URL(`/verify/certificate/${encodeURIComponent(row.certificate.verifyCode)}`, request.url).toString();
  const qrUrl = new URL("https://quickchart.io/qr");
  qrUrl.searchParams.set("text", verifyUrl); qrUrl.searchParams.set("size", "360"); qrUrl.searchParams.set("margin", "2"); qrUrl.searchParams.set("format", "png");
  let qrPng: Uint8Array;
  try {
    const response = await fetch(qrUrl, { signal: AbortSignal.timeout(12_000), cache: "no-store" });
    if (!response.ok) throw new Error(`QR provider returned HTTP ${response.status}`);
    qrPng = new Uint8Array(await response.arrayBuffer());
    if (!qrPng.length || qrPng.length > 500_000) throw new Error("QR image response was invalid");
  } catch (error) {
    console.error("Could not generate the certificate verification QR code", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "The verification QR code is temporarily unavailable. Please retry the download." }, { status: 503 });
  }
  const completedLevels = row.certificate.completedLevels;
  const pdf = await createCompletionCertificatePdf({
    studentName: row.student.displayName || [row.student.firstName, row.student.lastName].filter(Boolean).join(" ") || row.student.email,
    registrationNumber: row.student.registrationNumber ?? "Not assigned",
    department: row.certificate.departmentName,
    levels: completedLevels,
    certificateNumber: row.certificate.certificateNumber,
    issuedAt: row.certificate.issuedAt,
    completedAt: row.certificate.completedAt ?? row.certificate.issuedAt,
    issuedBy: row.issuerName ?? "Dream Languages Uganda",
    verifyUrl,
    logoJpeg: await readDlaLogoJpeg(),
    qrPng,
  });
  return new Response(pdf, { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${row.certificate.certificateNumber}.pdf"`,
    "Cache-Control": "private, no-store",
  } });
}
