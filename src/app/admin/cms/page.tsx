import { requireRole } from "@/lib/rbac";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { db } from "@/db";
import { cmsPages, newsPosts, partners, teacherRatings, testimonials, users, websiteTimetableEntries } from "@/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { PartnerAdd, PartnerRemove, TeacherRatingDecision } from "@/components/content-controls";
import { AdminCmsPageCreate, AdminCmsPageEditor, AdminNewsCreate, AdminNewsEditor, AdminReviewDecision } from "@/components/admin-cms-controls";
import { AnnouncementCreate } from "@/components/announcement-create";
import { classes, departments } from "@/db/schema";
import { AdminSocialLinksForm } from "@/components/admin-social-links-form";
import { getSocialLinks } from "@/lib/social-links";
import { CmsMediaLibrary } from "@/components/cms-media-library";
import { SITE_IMAGE_SLOTS } from "@/lib/site-image-slots";
import { AdminShopControl } from "@/components/admin-shop-control";
import { WebsiteTimetableManagement, type WebsiteTimetableEntry } from "@/components/website-timetable-management";

const nav = [{ href: "/admin", label: "Dashboard", icon: "🏠" }, { href: "/admin/recordings", label: "Class recordings", icon: "🎬" }, { href: "/admin/cms", label: "CMS", icon: "📝" }, { href: "/admin/sms", label: "Bulk SMS", icon: "✉️" }];

export default async function AdminCms() {
  await requireRole(["super_admin", "admin"]);
  const [pages, posts, reviews, socialLinks, websiteEntries] = await Promise.all([
    db.select().from(cmsPages).orderBy(desc(cmsPages.updatedAt)).limit(50),
    db.select().from(newsPosts).orderBy(desc(newsPosts.createdAt)).limit(50),
    db.select().from(testimonials).orderBy(desc(testimonials.createdAt)).limit(100),
    getSocialLinks(),
    db.select().from(websiteTimetableEntries).orderBy(desc(websiteTimetableEntries.startsAt)).limit(100),
  ]);
  const [schoolClasses, languages] = await Promise.all([
    db.select({ id: classes.id, name: classes.name }).from(classes).where(isNull(classes.deletedAt)).orderBy(classes.name),
    db.select({ id: departments.id, name: departments.name }).from(departments).where(and(isNull(departments.deletedAt), eq(departments.isLanguage, true))).orderBy(departments.name),
  ]);
  const partnerList = await db.select({ id: partners.id, name: partners.name }).from(partners).orderBy(partners.name);
  const ratingRows = await db
    .select({ id: teacherRatings.id, rating: teacherRatings.rating, comment: teacherRatings.comment, firstName: users.firstName, lastName: users.lastName, displayName: users.displayName })
    .from(teacherRatings)
    .innerJoin(users, eq(users.id, teacherRatings.teacherId))
    .where(eq(teacherRatings.published, false))
    .orderBy(desc(teacherRatings.createdAt))
    .limit(100);
  const pendingRatings = ratingRows.map((r) => ({ ...r, teacherName: r.displayName ?? ([r.firstName, r.lastName].filter(Boolean).join(" ") || "Teacher") }));
  return (
    <PortalShell title="Website CMS" nav={nav}>
      <h1 className="display-font text-2xl font-bold mb-4">Website CMS</h1>
      <p className="mb-5 text-sm opacity-70">Review published and draft website content. Updates appear on the public site when content is published.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5 lg:col-span-2" strong>
          <h2 className="font-semibold mb-2">Public website timetable ({websiteEntries.length})</h2>
          <p className="mb-4 text-sm opacity-70">Manage public website timetable entries here. Student and teacher class timetables are managed separately under Academic Timetable and are visible only to their assigned classes.</p>
          <WebsiteTimetableManagement entries={websiteEntries.map((entry): WebsiteTimetableEntry => ({ ...entry, startsAt: entry.startsAt.toISOString(), endsAt: entry.endsAt.toISOString(), description: entry.description ?? null, location: entry.location ?? null }))} />
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Create a website update</h2>
          <AdminNewsCreate />
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Social media pages</h2>
          <p className="mb-3 text-sm opacity-65">Manage the social links shown beside Legal in the website footer.</p>
          <AdminSocialLinksForm links={socialLinks} />
        </GlassCard>
        <GlassCard className="p-5 lg:col-span-2" strong>
          <h2 className="font-semibold mb-3">My DLA Shop</h2>
          <p className="mb-4 text-sm opacity-70">Add products or student artwork, upload photos, set prices and choose which items visitors can see. Visitors can contact DLA to order.</p>
          <AdminShopControl />
        </GlassCard>
        <GlassCard className="p-5 lg:col-span-2" strong>
          <h2 className="font-semibold mb-2">Website images and media library</h2>
          <p className="mb-4 text-sm opacity-70">Upload an image, keep it in the library, or publish it into a website image location. New images replace the current image while previous uploads remain available.</p>
          <CmsMediaLibrary slots={SITE_IMAGE_SLOTS} />
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Publish a school announcement</h2>
          <AnnouncementCreate classes={schoolClasses} languages={languages} allowAll />
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Create a website page</h2>
          <AdminCmsPageCreate />
        </GlassCard>
        <GlassCard className="p-5 lg:col-span-2" strong>
          <h2 className="font-semibold mb-3">Website pages ({pages.length})</h2>
          <p className="mb-4 text-xs opacity-65">Page content is plain text, safely escaped on display. Each save creates an audited version; archived and unpublished pages are not public.</p>
          {pages.length ? <div className="space-y-4">{pages.map((page: { id: string; title: string; slug: string; body: string | null; status: "draft" | "preview" | "published" | "unpublished" | "archived"; seoTitle: string | null; seoDescription: string | null; version: number }) => (
            <AdminCmsPageEditor key={page.id} page={page} />
          ))}</div> : <p className="text-sm opacity-65">No CMS pages have been created yet.</p>}
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">News and stories ({posts.length})</h2>
          {posts.length ? <div className="space-y-3">{posts.map((post: { id: string; title: string; slug: string; excerpt: string | null; body: string | null; status: string; coverUrl: string | null }) => (
            <AdminNewsEditor key={post.id} post={post} />
          ))}</div> : <p className="text-sm opacity-65">No news posts have been added yet.</p>}
        </GlassCard>
        <GlassCard className="p-5 lg:col-span-2" strong>
          <h2 className="font-semibold mb-3">Public reviews awaiting approval ({reviews.filter((review: { published: boolean | null }) => !review.published).length})</h2>
          {reviews.filter((review: { published: boolean | null }) => !review.published).length ? (
            <ul className="space-y-3">{reviews.filter((review: { published: boolean | null }) => !review.published).map((review: { id: string; authorName: string; rating?: number | null; quote: string }) => (
              <li className="rounded-xl border border-white/10 p-3" key={review.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><div className="font-semibold">{review.authorName} · {review.rating ?? 5}/5</div><p className="mt-1 text-sm opacity-75">{review.quote}</p></div>
                  <AdminReviewDecision reviewId={review.id} />
                </div>
              </li>
            ))}</ul>
          ) : <p className="text-sm opacity-65">No student reviews are awaiting approval.</p>}
          <div className="mt-4 text-xs opacity-65">Approved reviews are shown on the public website; rejected reviews remain unpublished.</div>
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Partners ({partnerList.length})</h2>
          <PartnerAdd />
          {partnerList.length ? <ul className="mt-4 space-y-2 text-sm">{partnerList.map((p) => (
            <li className="glass flex items-center justify-between gap-3 px-3 py-2" key={p.id}><span>{p.name}</span><PartnerRemove id={p.id} name={p.name} /></li>
          ))}</ul> : <p className="mt-3 text-sm opacity-65">No partners yet. Add one above and it appears on the website.</p>}
        </GlassCard>
        <GlassCard className="p-5" strong>
          <h2 className="font-semibold mb-3">Teacher ratings awaiting approval ({pendingRatings.length})</h2>
          {pendingRatings.length ? <ul className="space-y-3">{pendingRatings.map((r) => (
            <li className="rounded-xl border border-white/10 p-3" key={r.id}>
              <div className="font-semibold">{r.teacherName} · {r.rating}/5</div>
              {r.comment && <p className="mt-1 text-sm opacity-75">{r.comment}</p>}
              <div className="mt-2"><TeacherRatingDecision id={r.id} /></div>
            </li>
          ))}</ul> : <p className="text-sm opacity-65">No teacher ratings are waiting.</p>}
        </GlassCard>
        <GlassCard className="p-5 lg:col-span-2">
          <h2 className="font-semibold mb-2">Content workflow</h2>
          <p className="text-sm opacity-70">Publish news and blog updates, add or remove partners, and approve student reviews and teacher ratings before they appear on the public website.</p>
        </GlassCard>
      </div>
    </PortalShell>
  );
}
