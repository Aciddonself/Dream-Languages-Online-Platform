import Link from "next/link";
import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { DocumentStampTool } from "@/components/student-document-stamp-control";
import type { NavItem } from "@/lib/portal-nav";

const nav: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "🏠" },
  { href: "/admin/report-cards", label: "Report card template", icon: "🧾" },
  { href: "/admin/users?role=student#official-documents", label: "Digital stamp", icon: "🪪" },
];

export default async function AdminReportCardsPage() {
  await requireRole(["admin", "super_admin"]);

  return (
    <PortalShell title="Report Card Template" nav={nav}>
      <h1 className="display-font mb-2 text-3xl font-bold">DLA report card template</h1>
      <p className="mb-5 max-w-3xl text-sm opacity-70">Report cards are generated for students from their computed and published results. Students can download them from their portal after the results are published.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5" strong>
          <h2 className="mb-3 text-lg font-semibold">Included on the report</h2>
          <ul className="list-inside list-disc space-y-2 text-sm opacity-80">
            <li>Student name and registration number</li>
            <li>Language department and class level</li>
            <li>Published test and examination scores, grades, and teacher comments</li>
            <li>Promotion decision when one has been recorded</li>
            <li>DLA logo and the saved digital signatory stamp and date</li>
          </ul>
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="mb-3 text-lg font-semibold">Prepare student report cards</h2>
          <ol className="list-inside list-decimal space-y-2 text-sm opacity-80">
            <li>Teachers compute scores and submit them for admin or HOD review.</li>
            <li>Review the student record and apply or confirm the official stamp.</li>
            <li>Publish the approved result so it appears in the student portal.</li>
            <li>The student downloads the updated report from their portal.</li>
          </ol>
          <Link href="/admin/users?role=student#official-documents" className="btn-glass btn-glass-primary mt-5 inline-flex px-4 py-2 font-semibold">Manage student stamps</Link>
          <Link href="/admin/results" className="btn-glass mt-3 inline-flex px-4 py-2 font-semibold">Review submitted results</Link>
        </GlassCard>
      </div>
      <div className="mt-8"><DocumentStampTool /></div>
    </PortalShell>
  );
}
