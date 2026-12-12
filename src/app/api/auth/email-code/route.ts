import { NextResponse } from "next/server";
import { z } from "zod";
import { MFA_REQUIRED_ROLES } from "@/lib/auth";
import { PUBLIC_SIGN_IN_ROLES, validatePortalIdentity } from "@/lib/auth-sign-in";
import { roleHome } from "@/lib/rbac";
import { createSupabaseRouteClient } from "@/lib/supabase/server";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

export const dynamic = "force-dynamic";

const sendSchema = z.object({
  action: z.literal("send"), email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  turnstileToken: z.string().max(4096).optional(), portal: z.enum(["public", "admin"]), as: z.enum(PUBLIC_SIGN_IN_ROLES).optional(),
}).strict();
const verifySchema = z.object({
  action: z.literal("verify"), email: z.string().trim().email().max(255).transform((value) => value.toLowerCase()),
  code: z.string().regex(/^\d{6}$/), portal: z.enum(["public", "admin"]), as: z.enum(PUBLIC_SIGN_IN_ROLES).optional(),
}).strict();

async function mfaState(supabase: Awaited<ReturnType<typeof createSupabaseRouteClient>>["supabase"]) {
  const { data } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp.find((item) => item.status === "verified");
  return factor ? { mfa: "verify" as const, factorId: factor.id } : { mfa: "enroll" as const };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = z.object({ action: z.enum(["send", "verify"]) }).safeParse(body);
  if (!action.success) return NextResponse.json({ error: "Invalid sign-in request." }, { status: 400 });
  const schema = action.data.action === "send" ? sendSchema : verifySchema;
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and 6-digit code." }, { status: 400 });
  const input = parsed.data;

  const ipLimit = await rateLimit("email-code-ip", clientIp(request), 12, "10 m");
  if (!ipLimit.ok) return tooManyRequests(ipLimit.retryAfter);
  const emailLimit = await rateLimit("email-code-address", input.email, input.action === "send" ? 4 : 8, "15 m");
  if (!emailLimit.ok) return tooManyRequests(emailLimit.retryAfter);

  const { supabase, applyAuthCookies } = await createSupabaseRouteClient();
  if (input.action === "send") {
    const captcha = await verifyTurnstile(input.turnstileToken);
    if (!captcha.ok) {
      const status = captcha.reason === "provider_unavailable" || captcha.reason === "not_configured" ? 503 : 400;
      return NextResponse.json({ error: captcha.reason === "missing_token" ? "Complete the security check and try again." : "The security check could not be completed. Refresh it and try again." }, { status });
    }
    const portalRole = input.portal === "admin" ? undefined : input.as;
    if (input.portal === "public" && !portalRole) return NextResponse.json({ error: "Choose the account type before requesting a code." }, { status: 400 });
    const { error } = await supabase.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false },
    });
    if (error) {
      console.warn("Email sign-in code could not be sent", { status: error.status, code: error.code });
      // Avoid exposing whether a DLA account exists for the supplied address.
    }
    return applyAuthCookies(NextResponse.json({ ok: true, message: "If this email belongs to an active DLA account, a sign-in code has been sent." }));
  }

  const { data, error } = await supabase.auth.verifyOtp({ email: input.email, token: input.code, type: "email" });
  if (error || !data.user) return applyAuthCookies(NextResponse.json({ error: "The code is invalid or expired. Request a new code and try again." }, { status: 401 }));
  const account = await validatePortalIdentity(data.user, request, input.portal, input.portal === "public" ? input.as : undefined);
  if (!account) {
    await supabase.auth.signOut({ scope: "local" });
    return applyAuthCookies(NextResponse.json({ error: "This email code does not match an active account for the selected sign-in page." }, { status: 403 }));
  }
  if (MFA_REQUIRED_ROLES.includes(account.role)) {
    const state = await mfaState(supabase);
    return applyAuthCookies(NextResponse.json({ ok: true, ...state }));
  }
  return applyAuthCookies(NextResponse.json({ ok: true, redirectTo: roleHome(account.role) }));
}
