import { NextResponse } from "next/server";
import { z } from "zod";
import { PUBLIC_SIGN_IN_ROLES } from "@/lib/auth-sign-in";
import { adminHostAllowed } from "@/lib/admin-host";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { createSupabaseRouteClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function signInError(request: Request, portal: "public" | "admin", error: string) {
  const origin = new URL(request.url).origin;
  const target = new URL(portal === "admin" ? "/admin/sign-in" : "/login", origin);
  target.searchParams.set("error", error);
  return NextResponse.redirect(target);
}

export async function GET(request: Request) {
  const limited = await rateLimit("google-sign-in-start", clientIp(request), 20, "10 m");
  if (!limited.ok) return tooManyRequests(limited.retryAfter);
  const url = new URL(request.url);
  const portal = url.searchParams.get("portal") === "admin" ? "admin" : "public";
  const role = url.searchParams.get("as") ?? "";
  if (portal === "admin" && !adminHostAllowed(request)) return signInError(request, portal, "wrong_admin_host");
  if (portal === "public" && !PUBLIC_SIGN_IN_ROLES.includes(role as (typeof PUBLIC_SIGN_IN_ROLES)[number])) return signInError(request, portal, "choose_account_type");

  const { supabase, applyAuthCookies } = await createSupabaseRouteClient();
  const callback = new URL("/api/auth/google/callback", url.origin);
  callback.searchParams.set("portal", portal);
  if (portal === "public") callback.searchParams.set("as", role);
  const next = url.searchParams.get("next");
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) callback.searchParams.set("next", next.slice(0, 500));

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: callback.toString(), queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) return signInError(request, portal, "google_not_configured");
  return applyAuthCookies(NextResponse.redirect(data.url));
}
