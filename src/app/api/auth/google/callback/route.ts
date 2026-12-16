import { NextResponse } from "next/server";
import { MFA_REQUIRED_ROLES } from "@/lib/auth";
import { PUBLIC_SIGN_IN_ROLES, validatePortalIdentity } from "@/lib/auth-sign-in";
import { adminHostAllowed } from "@/lib/admin-host";
import { roleHome } from "@/lib/rbac";
import { createSupabaseRouteClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function signInError(request: Request, portal: "public" | "admin", error: string) {
  const origin = new URL(request.url).origin;
  const target = new URL(portal === "admin" ? "/admin/sign-in" : "/login", origin);
  target.searchParams.set("error", error);
  return NextResponse.redirect(target);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const portal = url.searchParams.get("portal") === "admin" ? "admin" : "public";
  const role = url.searchParams.get("as") ?? "";
  const code = url.searchParams.get("code");
  if (portal === "admin" && !adminHostAllowed(request)) return signInError(request, portal, "wrong_admin_host");
  if (portal === "public" && !PUBLIC_SIGN_IN_ROLES.includes(role as (typeof PUBLIC_SIGN_IN_ROLES)[number])) return signInError(request, portal, "choose_account_type");
  if (!code) return signInError(request, portal, "google_sign_in_failed");

  const { supabase, applyAuthCookies } = await createSupabaseRouteClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return applyAuthCookies(signInError(request, portal, "google_sign_in_failed"));
  const fromGoogle = data.user.app_metadata?.provider === "google" || data.user.identities?.some((identity) => identity.provider === "google");
  if (!fromGoogle || !data.user.email_confirmed_at) {
    await supabase.auth.signOut({ scope: "local" });
    return applyAuthCookies(signInError(request, portal, "google_email_unverified"));
  }

  const account = await validatePortalIdentity(data.user, request, portal, portal === "public" ? role : undefined);
  if (!account) {
    await supabase.auth.signOut({ scope: "local" });
    return applyAuthCookies(signInError(request, portal, "google_account_unavailable"));
  }

  const destination = url.searchParams.get("next");
  const safeNext = destination?.startsWith("/") && !destination.startsWith("//") && !destination.includes("\\") ? destination.slice(0, 500) : undefined;
  const target = new URL(portal === "admin" ? "/admin/sign-in" : "/login", url.origin);
  if (MFA_REQUIRED_ROLES.includes(account.role)) {
    target.searchParams.set("auth", "mfa");
    if (portal === "public") target.searchParams.set("as", account.role);
    if (safeNext) target.searchParams.set("next", safeNext);
  } else {
    const home = new URL(safeNext ?? roleHome(account.role), url.origin);
    return applyAuthCookies(NextResponse.redirect(home));
  }
  return applyAuthCookies(NextResponse.redirect(target));
}
