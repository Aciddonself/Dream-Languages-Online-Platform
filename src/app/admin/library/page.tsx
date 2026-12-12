import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminLibraryRequests } from "@/components/admin-library-requests";
import { requireRole } from "@/lib/rbac";
import { PORTAL_NAVS } from "@/lib/portal-nav";

export default async function AdminLibraryPage() {
  const user = await requireRole(["admin", "super_admin", "head_academics", "finance"]);
  return <PortalShell title="DLA Library" nav={PORTAL_NAVS[user.role]}><h1 className="display-font mb-2 text-3xl font-bold">Library requests</h1><p className="mb-5 text-sm opacity-70">Approve a 30-day reading period or decline the request. Students receive an in-portal notification.</p><GlassCard className="p-5"><AdminLibraryRequests /></GlassCard></PortalShell>;
}
