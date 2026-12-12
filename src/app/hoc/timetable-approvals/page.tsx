import { PortalShell } from "@/components/portal-shell";
import { SessionApprovalQueue } from "@/components/session-approval-queue";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [
  { href: "/hoc", label: "Dashboard", icon: "🏠" },
  { href: "/hoc/timetable-approvals", label: "Timetable approvals", icon: "🗓️" },
  { href: "/hoc/live-classes", label: "Live classes", icon: "🎥" },
  { href: "/hoc/timetable", label: "Timetable", icon: "📅" },
];
export default async function HocTimetableApprovalsPage() {
  await requireRole(["head_academics", "admin", "super_admin"]);
  return <PortalShell title="Head of Academics" nav={nav}><h1 className="display-font mb-2 text-3xl font-bold">Timetable approvals</h1><p className="mb-5 text-sm opacity-70">Review class schedules submitted by teachers before they are published.</p><SessionApprovalQueue /></PortalShell>;
}
