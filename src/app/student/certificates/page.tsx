import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { db } from "@/db";
import { certificates } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import { PORTAL_NAVS } from "@/lib/portal-nav";

export default async function StudentCertificatesPage() {
  const user = await requireRole(["student"]);
  const issued = await db.select().from(certificates).where(eq(certificates.studentId, user.id)).orderBy(desc(certificates.issuedAt));
  return <PortalShell title="DLA Certificates" nav={PORTAL_NAVS.student}>
    <h1 className="display-font mb-2 text-3xl font-bold">My certificates</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Certificates appear here after an administrator confirms completed final results and zero outstanding fees.</p>
    <div className="grid gap-3">{issued.map((certificate) => <GlassCard key={certificate.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div><h2 className="font-semibold">{certificate.departmentName ?? "DLA Language Programme"} completion</h2><p className="mt-1 text-sm">Levels: {certificate.level ?? "Course levels"}</p><p className="text-xs opacity-65">Certificate {certificate.certificateNumber ?? certificate.verifyCode} · Issued {new Intl.DateTimeFormat("en-UG", { dateStyle: "long", timeZone: "Africa/Kampala" }).format(certificate.issuedAt)}</p><p className="text-xs opacity-65">Fee balance confirmed: UGX {certificate.feeBalanceAtIssue.toLocaleString()}</p></div>
      <div className="flex flex-wrap gap-2"><Link className="btn-glass btn-glass-primary rounded-xl px-4 py-2 font-semibold" href={`/api/portal/certificates/${certificate.id}`}>Download certificate and completion letter</Link><Link className="btn-glass rounded-xl px-4 py-2 font-semibold" href="/api/portal/documents/final-report">Download final report card</Link></div>
    </GlassCard>)}{!issued.length && <GlassCard className="p-5 opacity-75">No completion certificates have been approved for your account yet. Contact the school administrator after completing your course and clearing your fees.</GlassCard>}</div>
  </PortalShell>;
}
