import { PortalShell } from "@/components/portal-shell";
import { SessionApprovalQueue } from "@/components/session-approval-queue";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [
  { href: "/admin", label: "Dashboard", icon: "🏠" },
  { href: "/admin/timetable-approvals", label: "Timetable approvals", icon: "🗓️" },
  { href: "/admin/academic", label: "Academic", icon: "🎓" },
  { href: "/admin/users", label: "Users", icon: "👥" },
];
export default async function AdminTimetableApprovalsPage() {
  await requireRole(["admin", "super_admin"]);
  return <PortalShell title="Admin Console" nav={nav}><h1 className="display-font mb-2 text-3xl font-bold">Timetable approvals</h1><p className="mb-5 text-sm opacity-70">Review class schedules submitted by teachers.</p><SessionApprovalQueue /></PortalShell>;
}
