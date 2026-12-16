import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminLibraryRequests } from "@/components/admin-library-requests";
import { AdminLibraryMaterials } from "@/components/admin-library-materials";
import { requireRole } from "@/lib/rbac";
import { PORTAL_NAVS } from "@/lib/portal-nav";

export default async function AdminLibraryPage() {
  const user = await requireRole(["admin", "super_admin", "head_academics", "finance"]);
  return <PortalShell title="DLA Library" nav={PORTAL_NAVS[user.role]}>
    <h1 className="display-font mb-2 text-3xl font-bold">DLA Library</h1>
    <p className="mb-5 text-sm opacity-70">Manage the school’s reading resources and student access requests.</p>
    {["admin", "super_admin", "head_academics"].includes(user.role) && <GlassCard className="mb-5 p-5"><AdminLibraryMaterials /></GlassCard>}
    <section aria-labelledby="library-requests-heading"><h2 id="library-requests-heading" className="mb-3 text-xl font-semibold">Student reading requests</h2><p className="mb-4 text-sm opacity-70">Approve a 30-day reading period or decline a request. Students receive an in-portal notification.</p><GlassCard className="p-5"><AdminLibraryRequests /></GlassCard></section>
  </PortalShell>;
}
