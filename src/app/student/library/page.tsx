import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { StudentLibrary } from "@/components/student-library";
import { requireRole } from "@/lib/rbac";

const nav = [
  { href: "/student", label: "Dashboard", icon: "🏠" },
  { href: "/student/library", label: "Library", icon: "📚" },
  { href: "/student/materials", label: "Class Materials", icon: "📄" },
  { href: "/student/assignments", label: "Assignments", icon: "🗂️" },
  { href: "/student/fees", label: "Fees", icon: "💰" },
];

export default async function StudentLibraryPage() {
  await requireRole(["student"]);
  return <PortalShell title="Student Portal" nav={nav}>
    <h1 className="display-font mb-2 text-3xl font-bold">DLA Learning Library</h1>
    <p className="mb-5 text-sm opacity-70">Browse language learning resources. Request access, then read approved items in your portal.</p>
    <GlassCard className="p-5"><StudentLibrary /></GlassCard>
  </PortalShell>;
}
