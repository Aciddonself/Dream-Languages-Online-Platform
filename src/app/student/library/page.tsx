import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { StudentLibrary } from "@/components/student-library";
import { requireRole } from "@/lib/rbac";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";

const nav = [
  { href: "/student", label: "Dashboard", icon: "🏠" },
  { href: "/student/library", label: "Library", icon: "📚" },
  { href: "/student/materials", label: "Class Materials", icon: "📄" },
  { href: "/student/assignments", label: "Assignments", icon: "🗂️" },
  { href: "/student/fees", label: "Fees", icon: "💰" },
];

export default async function StudentLibraryPage() {
  const user = await requireRole(["student"]);
  const financeAccess = await getStudentFinanceAccess(user.id);
  return <PortalShell title="Student Portal" nav={nav}>
    <h1 className="display-font mb-2 text-3xl font-bold">DLA Learning Library</h1>
    <p className="mb-5 text-sm opacity-70">Read PDFs and media shared with your assigned class. For general library titles, request access and wait for staff approval.</p>
    <GlassCard className="p-5"><StudentLibrary classMaterialsAvailable={financeAccess.canLearn} /></GlassCard>
  </PortalShell>;
}
