"use client";

import { useEffect, useState } from "react";

type RequestState = { status: string; reason: string; reviewNote?: string | null } | null;
export function StudentFeeDelayRequest() {
  const [request, setRequest] = useState<RequestState>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    fetch("/api/portal/fee-delay-request", { cache: "no-store" }).then((response) => response.json()).then((data) => setRequest(data.request ?? null)).catch(() => setError("Could not load your request status."));
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/portal/fee-delay-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.formErrors?.[0] ?? data.error ?? "Could not send your request.");
      setRequest({ status: "pending", reason }); setReason(""); setNotice("Your request has been sent to an administrator for review.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send your request."); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
    <h2 className="font-semibold">Payment delay request</h2>
    <p className="mt-1 text-sm opacity-70">If you need more time, explain the reason here. Only an administrator can approve temporary portal access after reviewing your reason.</p>
    {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-500/10 p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm">{error}</p>}
    {request?.status === "pending" ? <p className="mt-3 rounded-lg bg-amber-500/10 p-3 text-sm">Your request is awaiting review. Reason submitted: {request.reason}</p>
      : <form className="mt-3 space-y-3" onSubmit={submit}><label className="block text-sm font-medium" htmlFor="fee-delay-reason">Reason for requesting more time</label><textarea id="fee-delay-reason" className="input-glass min-h-24 w-full" minLength={10} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} required placeholder="Explain your circumstances so the administrator can review your request."/><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={busy || reason.trim().length < 10}>{busy ? "Sending…" : "Send request for review"}</button></form>}
    {request?.status === "rejected" && <p className="mt-3 text-sm">Your last request was declined. You may submit a new reason.</p>}
  </section>;
}
