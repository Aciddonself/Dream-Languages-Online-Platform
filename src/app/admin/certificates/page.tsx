import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminCompletionCertificates } from "@/components/admin-completion-certificates";
import { requireRole } from "@/lib/rbac";
import { PORTAL_NAVS } from "@/lib/portal-nav";

export default async function AdminCompletionCertificatesPage() {
  const user = await requireRole(["admin", "super_admin"]);
  return <PortalShell title="DLA Certificates" nav={PORTAL_NAVS[user.role]}>
    <h1 className="display-font mb-2 text-3xl font-bold">Completion certificates</h1>
    <p className="mb-5 max-w-3xl text-sm opacity-70">Review successfully completed language levels and confirm zero fees before issuing an official certificate and completion letter. Each PDF includes a QR verification link.</p>
    <GlassCard className="p-5" strong><AdminCompletionCertificates /></GlassCard>
  </PortalShell>;
}
