import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { analyticsEvents } from "@/db/schema";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  eventType: z.enum(["page_view", "click"]),
  path: z.string().min(1).max(500).startsWith("/"),
  targetPath: z.string().max(500).optional(),
  sessionId: z.string().uuid(),
  source: z.string().max(80).optional(),
  medium: z.string().max(80).optional(),
  campaign: z.string().max(120).optional(),
}).strict();

function privatePath(path: string) {
  return ["/admin", "/hoc", "/teacher", "/student", "/finance", "/applicant", "/login", "/admin-login", "/api"]
    .some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function allowedAnalyticsConsent(request: Request) {
  const consent = request.headers.get("cookie")?.match(/(?:^|;\s*)dla_cookie_consent=([^;]+)/)?.[1];
  return consent === "analytics" || consent === "all";
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  let originMatches = false;
  try { originMatches = Boolean(origin && new URL(origin).origin === new URL(request.url).origin); } catch { originMatches = false; }
  if (!originMatches) {
    return NextResponse.json({ error: "Origin rejected" }, { status: 403 });
  }
  if (!allowedAnalyticsConsent(request)) return NextResponse.json({ ok: true, skipped: true });

  const limit = await rateLimit("site-analytics", clientIp(request), 90, "1 m");
  if (!limit.ok) return tooManyRequests(limit.retryAfter);

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || privatePath(parsed.data?.path ?? "/")) {
    return NextResponse.json({ error: "Invalid analytics event" }, { status: 400 });
  }
  const event = parsed.data;
  const targetPath = event.targetPath?.slice(0, 500) ?? null;
  const cleanTag = (value: string | undefined, max: number) => value?.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, max) || null;

  try {
    await db.insert(analyticsEvents).values({
      eventType: event.eventType,
      path: event.path,
      targetPath,
      sessionId: event.sessionId,
      source: cleanTag(event.source, 80),
      medium: cleanTag(event.medium, 80),
      campaign: cleanTag(event.campaign, 120),
    });
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (error) {
    console.error("Could not store opted-in analytics event", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Analytics storage unavailable" }, { status: 503 });
  }
}
