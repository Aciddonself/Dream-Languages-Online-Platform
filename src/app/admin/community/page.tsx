import { DiscussionHub } from "@/components/discussion-hub";
import { PortalShell } from "@/components/portal-shell";
import { requireRole } from "@/lib/rbac";
import { getDiscussionHubData } from "@/lib/discussion-data";

export const dynamic = "force-dynamic";

const nav = [
  { href: "/admin", label: "Dashboard", icon: "🏠" },
  { href: "/admin/community", label: "Communities", icon: "💬" },
];

export default async function AdminCommunityPage() {
  const user = await requireRole(["admin", "super_admin"]);
  const data = await getDiscussionHubData(user.id, user.role);
  return (
    <PortalShell title="Admin Console" nav={nav}>
      <h1 className="display-font mb-2 text-3xl font-bold">Communities and discussions</h1>
      <p className="mb-5 text-sm opacity-65">Create and oversee open communities, department communities, and class discussions. Add a Google Meet link for live group conversations.</p>
      <DiscussionHub rooms={data.rooms} classes={data.classes} languages={data.languages} levels={data.levels} canCreate={data.canCreate} canTeachNumbers={false} currentUserId={user.id} />
    </PortalShell>
  );
}
