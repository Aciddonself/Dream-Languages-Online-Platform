import Link from "next/link";
import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { AdminCampaignLinkBuilder } from "@/components/admin-campaign-link-builder";
import { db } from "@/db";
import { analyticsEvents } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

const nav = [{ href: "/admin", label: "Dashboard", icon: "🏠" }, { href: "/admin/analytics", label: "Website analytics and ads", icon: "📊" }];
const platformLinks = [
  { name: "Meta Ads Manager", href: "https://adsmanager.facebook.com/", description: "Create Facebook and Instagram campaigns." },
  { name: "TikTok Ads Manager", href: "https://ads.tiktok.com/i18n/home", description: "Create TikTok campaigns and promote videos." },
  { name: "LinkedIn Campaign Manager", href: "https://www.linkedin.com/campaignmanager/", description: "Reach professional and institutional audiences." },
  { name: "Google Ads", href: "https://ads.google.com/", description: "Run Search, Display, and YouTube campaigns." },
];

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  await requireRole(["super_admin", "admin"]);
  const recent = sql`${analyticsEvents.occurredAt} >= now() - interval '30 days'`;
  let analyticsAvailable = true;
  let totals: Array<{ eventType: string; total: number }> = [];
  let sessions: Array<{ total: number }> = [];
  let visitorSessions = 0;
  let topPages: Array<{ path: string; total: number }> = [];
  let topClicks: Array<{ path: string; targetPath: string | null; total: number }> = [];
  let campaigns: Array<{ source: string | null; medium: string | null; campaign: string | null; visits: number; clicks: number }> = [];
  try {
    [totals, sessions, topPages, topClicks, campaigns] = await Promise.all([
      db.select({ eventType: analyticsEvents.eventType, total: count() }).from(analyticsEvents).where(recent).groupBy(analyticsEvents.eventType),
      db.select({ total: sql<number>`count(distinct ${analyticsEvents.sessionId})` }).from(analyticsEvents).where(and(eq(analyticsEvents.eventType, "page_view"), recent)),
      db.select({ path: analyticsEvents.path, total: count() }).from(analyticsEvents).where(and(eq(analyticsEvents.eventType, "page_view"), recent)).groupBy(analyticsEvents.path).orderBy(desc(count())).limit(12),
      db.select({ path: analyticsEvents.path, targetPath: analyticsEvents.targetPath, total: count() }).from(analyticsEvents).where(and(eq(analyticsEvents.eventType, "click"), recent, isNotNull(analyticsEvents.targetPath))).groupBy(analyticsEvents.path, analyticsEvents.targetPath).orderBy(desc(count())).limit(12),
      db.select({ source: analyticsEvents.source, medium: analyticsEvents.medium, campaign: analyticsEvents.campaign, visits: sql<number>`count(*) filter (where ${analyticsEvents.eventType} = 'page_view')`, clicks: sql<number>`count(*) filter (where ${analyticsEvents.eventType} = 'click')` })
        .from(analyticsEvents).where(and(recent, isNotNull(analyticsEvents.source)))
        .groupBy(analyticsEvents.source, analyticsEvents.medium, analyticsEvents.campaign).orderBy(desc(sql`count(*)`)).limit(12),
    ]);
    visitorSessions = Number(sessions[0]?.total ?? 0);
  } catch (error) {
    analyticsAvailable = false;
    console.error("Could not load website analytics dashboard", error instanceof Error ? error.name : "UnknownError");
  }
  const visitCount = Number(totals.find((row) => row.eventType === "page_view")?.total ?? 0);
  const clickCount = Number(totals.find((row) => row.eventType === "click")?.total ?? 0);

  return (
    <PortalShell title="Website analytics and ads" nav={nav}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="display-font text-2xl font-bold">Website analytics and ads</h1><p className="mt-1 text-sm opacity-70">Consent based public website activity from the last 30 days.</p></div><Link className="text-sm underline" href="https://analytics.google.com/" target="_blank" rel="noreferrer">Open Google Analytics 4</Link></div>
      {!analyticsAvailable && <GlassCard className="mb-4 border border-[var(--warning)]/40 p-4 text-sm">Website analytics storage is not ready. Apply the new database migration, then refresh this page.</GlassCard>}
      <div className="grid gap-4 sm:grid-cols-2">
        <GlassCard className="p-5"><div className="text-sm opacity-65">Visitor sessions</div><div className="mt-2 text-3xl font-bold">{visitorSessions.toLocaleString()}</div><p className="mt-1 text-xs opacity-60">One browser tab session, not a verified unique person.</p></GlassCard>
        <GlassCard className="p-5"><div className="text-sm opacity-65">Page views</div><div className="mt-2 text-3xl font-bold">{visitCount.toLocaleString()}</div><p className="mt-1 text-xs opacity-60">Public page loads after analytics consent.</p></GlassCard>
        <GlassCard className="p-5"><div className="text-sm opacity-65">Link and button clicks</div><div className="mt-2 text-3xl font-bold">{clickCount.toLocaleString()}</div><p className="mt-1 text-xs opacity-60">Public website clicks after analytics consent.</p></GlassCard>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <GlassCard className="p-5"><h2 className="mb-3 font-semibold">Most visited pages</h2>{topPages.length ? <div className="space-y-2">{topPages.map((row) => <div key={row.path} className="flex justify-between gap-3 border-b border-[var(--border-strong)] pb-2 text-sm"><span className="break-all">{row.path}</span><strong>{Number(row.total).toLocaleString()}</strong></div>)}</div> : <p className="text-sm opacity-65">No visits recorded yet. Visitors must allow analytics cookies before activity is stored.</p>}</GlassCard>
        <GlassCard className="p-5"><h2 className="mb-3 font-semibold">Most clicked destinations</h2>{topClicks.length ? <div className="space-y-2">{topClicks.map((row, index) => <div key={`${row.path}:${row.targetPath}:${index}`} className="flex justify-between gap-3 border-b border-[var(--border-strong)] pb-2 text-sm"><span className="min-w-0 break-all">{row.path} → {row.targetPath}</span><strong>{Number(row.total).toLocaleString()}</strong></div>)}</div> : <p className="text-sm opacity-65">No public clicks recorded yet.</p>}</GlassCard>
      </div>
      <GlassCard className="mt-4 p-5"><h2 className="mb-3 font-semibold">Campaign performance by tagged source</h2>{campaigns.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b border-[var(--border-strong)]"><th className="p-2">Source</th><th className="p-2">Medium</th><th className="p-2">Campaign</th><th className="p-2">Visits</th><th className="p-2">Clicks</th></tr></thead><tbody>{campaigns.map((item, index) => <tr key={`${item.source}:${item.medium}:${item.campaign}:${index}`} className="border-b border-[var(--border-strong)]"><td className="p-2">{item.source}</td><td className="p-2">{item.medium || "Unlabelled"}</td><td className="p-2">{item.campaign || "Unlabelled"}</td><td className="p-2">{Number(item.visits).toLocaleString()}</td><td className="p-2">{Number(item.clicks).toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="text-sm opacity-65">Use a tagged campaign link below to compare traffic by source.</p>}</GlassCard>
      <GlassCard className="mt-4 space-y-4 p-5"><div><h2 className="font-semibold">Prepare a campaign link</h2><p className="mt-1 text-sm opacity-70">Tag each ad link so visits and clicks appear under the right campaign. The link is copied for use in the platform.</p></div><AdminCampaignLinkBuilder /></GlassCard>
      <GlassCard className="mt-4 p-5"><h2 className="mb-3 font-semibold">Open an advertising platform</h2><div className="grid gap-3 sm:grid-cols-2">{platformLinks.map((platform) => <a key={platform.name} className="glass rounded-xl border border-[var(--border-strong)] p-4 hover:brightness-95" href={platform.href} target="_blank" rel="noreferrer"><strong>{platform.name}</strong><p className="mt-1 text-sm opacity-70">{platform.description}</p><span className="mt-3 inline-block text-sm underline">Open Ads Manager ↗</span></a>)}</div><p className="mt-3 text-xs opacity-60">Campaign publishing and spend are managed by the platform. Sign in to a school-owned advertising account there; this dashboard does not submit ads or authorize charges.</p></GlassCard>
    </PortalShell>
  );
}
