"use client";
import { useEffect, useRef, useState } from "react";
import { GlassCard, GlassButton, GlassInput } from "@/components/ui/glass";
import { PasswordInput } from "@/components/ui/password-input";
import { toast } from "sonner";
import Link from "next/link";
import Script from "next/script";
import Image from "next/image";

type Step =
  | { kind: "password" }
  | { kind: "email_code" }
  | { kind: "starting_mfa" }
  | { kind: "verify"; factorId: string }
  | { kind: "enroll"; factorId: string; qrCode: string; secret: string };

type TurnstileApi = {
  render: (el: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
    "timeout-callback": () => void;
  }) => string;
  reset: (widgetId?: string) => void;
};

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

const roleOptions = [
  { value: "student", label: "Student" },
  { value: "teacher", label: "Teacher" },
  { value: "head_academics", label: "Head of Academics" },
  { value: "finance", label: "Finance" },
  { value: "applicant", label: "Applicant" },
];

export function LoginForm({ mode = "public" }: { mode?: "public" | "admin" }) {
  return <LoginPanel mode={mode} />;
}

function LoginPanel({ mode }: { mode: "public" | "admin" }) {
  const isAdmin = mode === "admin";
  const [searchString, setSearchString] = useState("");
  const search = new URLSearchParams(searchString);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [method, setMethod] = useState<"password" | "email">("password");
  const [signInAs, setSignInAs] = useState("student");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [captchaLoadError, setCaptchaLoadError] = useState(false);
  const widget = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const googleMfaStarted = useRef(false);
  const captchaUnavailable = process.env.NODE_ENV === "production" && !siteKey;
  const authNotConfigured = search.get("error") === "auth_not_configured";
  const serverSessionRejected = search.get("error") === "server_session_rejected";
  const proxySessionMissing = search.get("error") === "proxy_session_missing";
  const authMessage: Record<string, string> = {
    google_not_configured: "Google sign in is not configured yet. Use your password or email code for now.",
    google_sign_in_failed: "Google sign in did not complete. Please try again.",
    google_email_unverified: "Google must confirm your email before it can be used to sign in.",
    google_account_unavailable: "This Google account is not linked to an active DLA account for this sign in page. Ask an administrator to check the account email and role.",
    wrong_admin_host: "Administrators must sign in using the administrator sign in address.",
    choose_account_type: "Choose your account type, then start Google sign in again.",
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) setSearchString(window.location.search); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(searchString);
    if (params.get("auth") !== "mfa" || googleMfaStarted.current) return;
    googleMfaStarted.current = true;
    const selectedRole = params.get("as");
    void (async () => {
      try {
        queueMicrotask(() => {
          if (!isAdmin && roleOptions.some((option) => option.value === selectedRole)) setSignInAs(selectedRole!);
          setStep({ kind: "starting_mfa" });
        });
        const status = await post("/api/auth/mfa", { action: "status" });
        if (!status.res.ok) throw new Error(status.data.error || "Could not check authenticator status.");
        const state = status.data as { mfa?: string; factorId?: string };
        if (state.mfa === "verify" && state.factorId) {
          setCode("");
          setStep({ kind: "verify", factorId: state.factorId });
        } else {
          const enrolled = await post("/api/auth/mfa", { action: "enroll" });
          if (!enrolled.res.ok) throw new Error(enrolled.data.error || "Could not start authenticator setup.");
          setCode("");
          setStep({ kind: "enroll", factorId: enrolled.data.factorId, qrCode: enrolled.data.qrCode, secret: enrolled.data.secret });
        }
      } catch (cause) {
        setStep({ kind: "password" });
        fail(cause instanceof Error ? cause.message : "Could not continue sign in. Return and try again.");
      }
    })();
  }, [searchString, isAdmin]);

  // Deep link only if it stays inside the role's own portal; otherwise use the server-chosen home.
  function destination(home?: string) {
    const next = search.get("next");
    const base = home || "/";
    if (next && next.startsWith(base) && base !== "/" && !next.startsWith("//") && !next.includes("\\")) return next;
    return base;
  }

  useEffect(() => {
    if (!siteKey) return;
    const w = window as unknown as { turnstile?: TurnstileApi };
    let active = true;
    const timer = setInterval(() => {
      if (siteKey && widget.current && w.turnstile && !widget.current.hasChildNodes()) {
        try {
          widgetId.current = w.turnstile.render(widget.current, {
            sitekey: siteKey,
            callback: (token) => { setCaptcha(token); setCaptchaLoadError(false); },
            "expired-callback": () => setCaptcha(""),
            "error-callback": () => { setCaptcha(""); setCaptchaLoadError(true); },
            "timeout-callback": () => setCaptcha(""),
          });
        } catch {
          setCaptchaLoadError(true);
        }
        clearInterval(timer);
      }
    }, 300);
    const loadTimeout = window.setTimeout(() => {
      if (active && !widgetId.current) setCaptchaLoadError(true);
    }, 10000);
    return () => { active = false; clearInterval(timer); clearTimeout(loadTimeout); };
  }, []);

  async function post(url: string, payload: object) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  async function finishSignIn(redirectTo?: string) {
    const response = await fetch("/api/auth/session-status", { cache: "no-store" });
    const session = await response.json().catch(() => ({}));
    const expectedRole = isAdmin ? ["super_admin", "admin"].includes(session.role) : session.role === signInAs;
    if (!response.ok || session.authenticated !== true) {
      const issue = typeof session.issue === "string" ? session.issue : `http_${response.status}`;
      fail(`Your credentials were accepted, but the sign-in session check failed (${issue}). Refresh and try again. If it repeats, share this code with support: AUTH_${issue.toUpperCase()}.`);
      return;
    }
    if (!expectedRole) {
      fail("Your sign-in session belongs to a different account role. Please use the correct sign-in page. Reference: AUTH_ROLE_MISMATCH.");
      return;
    }
    if (isAdmin && session.assuranceLevel !== "aal2") {
      fail("The authenticator step did not complete verification. Sign in again and enter the current code. Reference: AUTH_MFA_NOT_VERIFIED.");
      return;
    }
    toast.success("Signed in successfully.");
    window.location.replace(destination(redirectTo));
  }

  function fail(message: string) {
    setError(message);
    toast.error(message);
  }

  async function continueMfa(result: { mfa?: string; factorId?: string }) {
    if (result.mfa === "verify" && result.factorId) {
      setCode("");
      setStep({ kind: "verify", factorId: result.factorId });
      return;
    }
    const enrolled = await post("/api/auth/mfa", { action: "enroll" });
    if (!enrolled.res.ok) throw new Error(enrolled.data.error || "Could not start authenticator setup.");
    setCode("");
    setStep({ kind: "enroll", factorId: enrolled.data.factorId, qrCode: enrolled.data.qrCode, secret: enrolled.data.secret });
  }

  function resetTurnstile() {
    setCaptcha("");
    const w = window as unknown as { turnstile?: TurnstileApi };
    if (widgetId.current && w.turnstile) w.turnstile.reset(widgetId.current);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      if (step.kind === "password" && method === "email") {
        const { res, data } = await post("/api/auth/email-code", { action: "send", email, turnstileToken: captcha || undefined, portal: mode, ...(isAdmin ? {} : { as: signInAs }) });
        resetTurnstile();
        if (!res.ok) return fail(data.error || "Could not send a sign in code.");
        setStep({ kind: "email_code" });
        toast.success(data.message || "Check your email for a sign in code.");
        return;
      }
      if (step.kind === "password") {
        const { res, data } = await post("/api/auth/login", { email, password, turnstileToken: captcha || undefined, portal: mode, ...(isAdmin ? {} : { as: signInAs }) });
        resetTurnstile();
        if (!res.ok) return fail(data.error || "Sign in failed. Check your email and password.");
        if (data.mfa) { await continueMfa(data as { mfa?: string; factorId?: string }); return; }
        await finishSignIn(data.redirectTo);
        return;
      }
      if (step.kind === "email_code") {
        const { res, data } = await post("/api/auth/email-code", { action: "verify", email, code, portal: mode, ...(isAdmin ? {} : { as: signInAs }) });
        if (!res.ok) return fail(data.error || "The sign in code could not be verified.");
        if (data.mfa) { await continueMfa(data as { mfa?: string; factorId?: string }); return; }
        await finishSignIn(data.redirectTo);
        return;
      }
      if (step.kind === "starting_mfa") return;
      const { res, data } = await post("/api/auth/mfa", { action: "verify", factorId: step.factorId, code });
      if (!res.ok) return fail(data.error || "Invalid code");
      await finishSignIn(data.redirectTo);
    } catch {
      resetTurnstile();
      fail("Unable to reach the sign-in service. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function resendEmailCode() {
    setLoading(true);
    setError("");
    try {
      const { res, data } = await post("/api/auth/email-code", { action: "send", email, turnstileToken: captcha || undefined, portal: mode, ...(isAdmin ? {} : { as: signInAs }) });
      resetTurnstile();
      if (!res.ok) return fail(data.error || "Could not resend the sign-in code.");
      toast.success(data.message || "If this email belongs to an active DLA account, a new code has been sent.");
    } catch {
      fail("Unable to reach the sign-in service. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center px-4 py-8 md:px-8">
      {siteKey && <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" />}
      <GlassCard className="login-split w-full max-w-5xl overflow-hidden" strong>
        <div className="login-split-form p-8 md:p-12">
        <h1 className="text-3xl mb-1">{step.kind === "email_code" ? "Check your email" : step.kind === "password" ? isAdmin ? "Administrator sign in" : "Welcome back" : "Two-factor authentication"}</h1>
        <p className="text-sm opacity-70 mb-6">{step.kind === "password" ? (isAdmin ? "Restricted access for DLA administrators" : "Sign in to DLA Learning Hub") : step.kind === "email_code" ? isAdmin ? "Enter your email code, then complete administrator authenticator verification." : "Enter the one-time code sent to your email to finish signing in." : "Enter the 6-digit code from your authenticator app"}</p>
        {authNotConfigured && (
          <div role="alert" className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-3 py-2 text-xs text-[var(--warning)]">
            Authentication is not configured yet. Add Supabase URL and anon key in your local environment before signing in.
          </div>
        )}
        {serverSessionRejected && (
          <div role="alert" className="mb-4 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
            The password and authenticator step completed, but the admin dashboard could not confirm the server session. Reference: AUTH_SERVER_SESSION_REJECTED.
          </div>
        )}
        {proxySessionMissing && (
          <div role="alert" className="mb-4 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
            The admin page request arrived without a session the server could verify. Reference: AUTH_PROXY_SESSION_MISSING.
          </div>
        )}
        {search.get("error") && authMessage[search.get("error")!] && (
          <div role="alert" className="mb-4 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
            {authMessage[search.get("error")!]}
          </div>
        )}
        <form onSubmit={submit} className="space-y-4">
          {step.kind === "password" ? (
            <>
              {!isAdmin && (
                <label className="block text-sm">
                  <span className="mb-1 block opacity-80">Sign in as</span>
                  <select className="glass px-4 py-2.5 w-full outline-none focus:ring-2 focus:ring-[var(--brand-accent)]" value={signInAs} onChange={(e) => setSignInAs(e.target.value)}>
                    {roleOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <GlassInput type="email" placeholder="DLA email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              {method === "password" && <PasswordInput placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}
              <div className="grid grid-cols-2 gap-2" aria-label="Sign in method">
                <button type="button" className={`glass rounded-xl px-3 py-2 text-sm font-semibold ${method === "password" ? "ring-2 ring-[var(--brand-accent)]" : "opacity-70"}`} onClick={() => { setMethod("password"); setError(""); }}>Password</button>
                <button type="button" className={`glass rounded-xl px-3 py-2 text-sm font-semibold ${method === "email" ? "ring-2 ring-[var(--brand-accent)]" : "opacity-70"}`} onClick={() => { setMethod("email"); setPassword(""); setError(""); }}>Email code</button>
              </div>
            </>
          ) : step.kind === "email_code" ? (
            <>
              <p className="text-sm">Enter the six digit code sent to <strong>{email}</strong>. It expires after a short time.</p>
              <GlassInput inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit email code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
              <button type="button" disabled={loading || (captchaUnavailable || (!!siteKey && !captcha))} className="text-sm font-semibold text-[var(--brand-primary)] underline disabled:opacity-50" onClick={() => void resendEmailCode()}>Resend code</button>
              <button type="button" className="text-sm font-semibold text-[var(--brand-primary)] underline" onClick={() => { setStep({ kind: "password" }); setCode(""); setError(""); }}>Use a different sign-in method</button>
            </>
          ) : (
            <>
              {step.kind === "starting_mfa" && <p className="text-sm">Preparing authenticator verification…</p>}
              {step.kind === "enroll" && (
                <div className="space-y-2 text-sm">
                  <p>Scan this QR code with Google Authenticator, Microsoft Authenticator or similar, then enter the code.</p>
                  <Image src={step.qrCode.trimEnd()} alt="2FA QR code" width={180} height={180} unoptimized className="bg-white p-2 rounded" />
                  <p className="opacity-70 break-all">Manual key: {step.secret}</p>
                </div>
              )}
              {(step.kind === "enroll" || step.kind === "verify") && <GlassInput inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6-digit authenticator code" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />}
            </>
          )}
          {(step.kind === "password" || step.kind === "email_code") && siteKey && <div ref={widget} />}
          {(step.kind === "password" || step.kind === "email_code") && captchaUnavailable && <p role="alert" className="text-sm text-[var(--danger)]">Secure sign in is temporarily unavailable because its CAPTCHA key is not configured.</p>}
          {(step.kind === "password" || step.kind === "email_code") && siteKey && captchaLoadError && <p role="alert" className="text-sm text-[var(--danger)]">The security check could not load. Refresh the page and try again.</p>}
          {error && <div role="alert" className="text-sm text-[var(--danger)]">{error}</div>}
          <GlassButton type="submit" className="w-full" loading={loading} disabled={step.kind === "password" && (captchaUnavailable || (!!siteKey && !captcha)) || step.kind === "starting_mfa"}>
            {loading ? "Please wait..." : step.kind === "password" ? method === "email" ? "Send sign-in code" : "Sign in with password" : step.kind === "email_code" ? "Verify email code" : step.kind === "starting_mfa" ? "Preparing…" : "Verify authenticator code"}
          </GlassButton>
          {step.kind === "password" && (
            <>
              <div className="flex items-center gap-3 py-1 text-xs opacity-60"><span className="h-px flex-1 bg-current" />or<span className="h-px flex-1 bg-current" /></div>
              <a className="glass flex w-full items-center justify-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold hover:brightness-95" href={`/api/auth/google?portal=${mode}${isAdmin ? "" : `&as=${encodeURIComponent(signInAs)}`}${search.get("next") ? `&next=${encodeURIComponent(search.get("next")!)}` : ""}`}>
                <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                  <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.7-2 5-4.2 6.5v5.3h6.8c4-3.7 6-9.1 6-15.5z" />
                  <path fill="#34A853" d="M24 44c5.4 0 10-1.8 13.3-4.9l-6.8-5.3c-1.8 1.2-4.1 2-6.5 2-5 0-9.3-3.4-10.8-8H6.2v5.4C9.5 39.8 16.2 44 24 44z" />
                  <path fill="#FBBC05" d="M13.2 27.8a12 12 0 0 1 0-7.6v-5.4H6.2a20 20 0 0 0 0 18.4l7-5.4z" />
                  <path fill="#EA4335" d="M24 12.2c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.2 29.5 4 24 4 16.2 4 9.5 8.2 6.2 14.8l7 5.4c1.5-4.6 5.8-8 10.8-8z" />
                </svg>
                <span>Continue with Google</span>
              </a>
            </>
          )}
        </form>
        <div className="mt-4 text-sm opacity-70">
          {isAdmin ? (
            <p><Link href="/admin/forgot-password" className="text-[var(--brand-primary)]">Administrator password recovery</Link></p>
          ) : (
            <>
              <p>Account credentials are issued by a DLA administrator.</p>
              <p className="mt-2"><Link href="/apply" className="text-[var(--brand-primary)]">Apply to study at DLA</Link></p>
            </>
          )}
        </div>
        </div>
        <div className="login-split-image" aria-hidden={false}>
          <Image src="/site-media/teacher-joseph-mabadiliko.jpg" alt="Mr Joseph Mabadiliko, DLA teacher" fill priority sizes="(min-width: 768px) 480px, 0px" className="object-contain" />
          <div className="login-split-caption">
            <strong>Mr Joseph Mabadiliko</strong>
            <span>Dream Languages Uganda</span>
          </div>
        </div>
      </GlassCard>
    </main>
  );
}
