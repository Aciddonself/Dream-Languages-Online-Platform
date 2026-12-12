import Link from "next/link";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { db } from "@/db";
import { libraryRequests, materials } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const nav = [{ href: "/student", label: "Dashboard", icon: "🏠" }, { href: "/student/library", label: "Library", icon: "📚" }];

export default async function ReadLibraryResource({ params }: { params: Promise<{ materialId: string }> }) {
  const user = await requireRole(["student"]);
  const { materialId } = await params;
  const [item] = await db.select({ id: materials.id, title: materials.title, type: materials.type, description: materials.description })
    .from(materials).innerJoin(libraryRequests, and(eq(libraryRequests.materialId, materials.id), eq(libraryRequests.studentId, user.id), eq(libraryRequests.status, "approved")))
    .where(and(eq(materials.id, materialId), or(isNull(libraryRequests.expiresAt), gt(libraryRequests.expiresAt, new Date())))).limit(1);
  if (!item) notFound();
  return <PortalShell title="Student Portal" nav={nav}><div className="mb-4 flex items-center justify-between gap-3"><div><h1 className="display-font text-2xl font-bold">{item.title}</h1><p className="text-sm opacity-65">Read-only library viewer · Downloads are not offered</p></div><Link className="btn-glass rounded-xl px-4 py-2" href="/student/library">Back to library</Link></div>
    <GlassCard className="p-3">{item.type?.startsWith("video/") ? <video className="max-h-[80vh] w-full rounded-xl bg-black" controls src={`/api/portal/library/${item.id}`} /> : item.type?.startsWith("audio/") ? <audio className="w-full" controls src={`/api/portal/library/${item.id}`} /> : <iframe title={item.title} src={`/api/portal/library/${item.id}`} className="h-[75vh] w-full rounded-xl bg-white" />}
      {item.description && <p className="mt-3 text-sm opacity-70">{item.description}</p>}</GlassCard>
  </PortalShell>;
}
