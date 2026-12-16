import { DiscussionHub } from "@/components/discussion-hub";
import { PortalShell } from "@/components/portal-shell";
import { requireRole } from "@/lib/rbac";
import { getDiscussionHubData } from "@/lib/discussion-data";

export const dynamic = "force-dynamic";

const nav = [{ href: "/community", label: "Community", icon: "💬" }];

export default async function CommunityMemberPage() {
  const user = await requireRole(["guest"]);
  const data = await getDiscussionHubData(user.id, user.role);
  return <PortalShell title="DLA Community" nav={nav}>
    <h1 className="display-font mb-2 text-3xl font-bold">DLA Community</h1>
    <p className="mb-5 text-sm opacity-70">Discuss language learning, share useful resource links, and schedule community Google Meet sessions. This account has no access to student classes, fees, exams, or school records.</p>
    <DiscussionHub rooms={data.rooms} classes={[]} canCreate currentUserId={user.id} canTeachNumbers={false} communityMode />
  </PortalShell>;
}
