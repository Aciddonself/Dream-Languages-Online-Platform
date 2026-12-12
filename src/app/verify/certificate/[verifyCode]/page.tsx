import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { certificates, users } from "@/db/schema";

export const dynamic = "force-dynamic";

export default async function VerifyCertificatePage({ params }: { params: Promise<{ verifyCode: string }> }) {
  const { verifyCode } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(verifyCode)) notFound();
  const [record] = await db.select({ certificate: certificates, student: users })
    .from(certificates).innerJoin(users, eq(certificates.studentId, users.id)).where(eq(certificates.verifyCode, verifyCode)).limit(1);
  if (!record || !record.certificate.certificateNumber) notFound();
  const name = record.student.displayName || [record.student.firstName, record.student.lastName].filter(Boolean).join(" ") || "DLA Student";
  const levels = record.certificate.completedLevels ?? [];
  return <main className="min-h-screen bg-[var(--background)] p-6 text-[var(--foreground)]"><div className="mx-auto mt-12 max-w-2xl rounded-3xl border border-[var(--brand-accent)] bg-[var(--surface)] p-8 shadow-xl">
    <p className="text-sm font-bold uppercase tracking-wider text-[var(--brand-primary)]">Dream Languages Uganda · Certificate verification</p>
    <h1 className="display-font mt-3 text-3xl font-bold">Verified certificate</h1>
    <p className="mt-3">This official record confirms that <strong>{name}</strong> completed the <strong>{record.certificate.departmentName}</strong> programme.</p>
    <dl className="mt-6 grid gap-3 text-sm"><div><dt className="opacity-60">Registration number</dt><dd className="font-semibold">{record.student.registrationNumber ?? "Not assigned"}</dd></div><div><dt className="opacity-60">Completed levels</dt><dd className="font-semibold">{levels.map((level) => `${level.code} — ${level.name}`).join(", ") || record.certificate.level}</dd></div><div><dt className="opacity-60">Certificate number</dt><dd className="font-semibold">{record.certificate.certificateNumber}</dd></div><div><dt className="opacity-60">Issued</dt><dd className="font-semibold">{new Intl.DateTimeFormat("en-UG", { dateStyle: "long", timeZone: "Africa/Kampala" }).format(record.certificate.issuedAt)}</dd></div><div><dt className="opacity-60">Fee clearance at approval</dt><dd className="font-semibold">UGX {record.certificate.feeBalanceAtIssue.toLocaleString()} outstanding</dd></div></dl>
    <p className="mt-6 border-t border-current/10 pt-4 text-xs opacity-65">This page verifies the certificate record issued by Dream Languages And Adult Literacy Uganda Limited.</p>
  </div></main>;
}
