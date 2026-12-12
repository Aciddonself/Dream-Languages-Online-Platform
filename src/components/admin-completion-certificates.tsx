"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass";

type Candidate = {
  studentId: string; studentName: string; registrationNumber: string | null; departmentId: string; departmentName: string;
  levels: { classId: string; levelId: string; code: string; name: string; className: string; completedAt: string | null }[];
  balances: { currency: string; amount: number }[]; feesCleared: boolean; courseCompleted: boolean;
  issuedCertificate: { certificateNumber: string | null; issuedAt: string } | null;
};

async function responseJson(response: Response) {
  const data = await response.json().catch(() => null) as { error?: string; message?: string; candidates?: Candidate[] } | null;
  if (!data || typeof data !== "object") throw new Error(`Certificate service returned an unreadable response (HTTP ${response.status}).`);
  return data;
}

export function AdminCompletionCertificates() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setError("");
    const response = await fetch("/api/admin/certificates", { cache: "no-store" });
    const data = await responseJson(response);
    if (!response.ok) throw new Error(data.error ?? "Could not load completion records.");
    setCandidates(data.candidates ?? []);
  }

  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load completion records.")).finally(() => setLoading(false)); }, []);

  async function approve() {
    if (!selected || !confirmed) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/certificates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId: selected.studentId, departmentId: selected.departmentId }) });
      const data = await responseJson(response);
      if (!response.ok) throw new Error(data.error ?? "Could not approve the certificate.");
      setNotice(data.message ?? "Completion certificate issued."); setSelected(null); setConfirmed(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not issue the certificate."); }
    finally { setBusy(false); }
  }

  return <div className="grid gap-4">
    <p className="text-sm opacity-75">Only students with a completed enrolment, a published passing final result, and fee schedules paid to zero are eligible. Approval records the zero-balance check and issues a two-page certificate and completion letter with a verification QR.</p>
    {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">{notice}</p>}
    {selected && <GlassCard strong className="grid gap-3 border border-[var(--brand-accent)] p-5">
      <div><h2 className="font-semibold">Confirm completion and zero-balance approval</h2><p className="mt-1 text-sm">{selected.studentName} · {selected.registrationNumber ?? "No registration number"} · {selected.departmentName}</p><p className="mt-2 text-sm">Completed levels: {selected.levels.map((level) => `${level.code} — ${level.name}`).join(", ")}</p><p className="mt-1 text-sm font-semibold">Outstanding fees: {selected.balances.length ? selected.balances.map((balance) => `${balance.currency} ${balance.amount.toLocaleString()}`).join(" · ") : "No fee schedules recorded"}</p></div>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" /><span>I have checked the student's published final results, completed levels, and finance records and approve the DLA zero-balance confirmation.</span></label>
      <div className="flex flex-wrap gap-2"><button type="button" className="btn-glass btn-glass-primary rounded-xl px-4 py-2 font-semibold disabled:opacity-50" disabled={!confirmed || busy || !selected.feesCleared} onClick={() => void approve()}>{busy ? "Issuing…" : "Approve and issue certificate"}</button><button type="button" className="btn-glass rounded-xl px-4 py-2" disabled={busy} onClick={() => { setSelected(null); setConfirmed(false); }}>Cancel</button></div>
    </GlassCard>}
    {loading ? <GlassCard className="p-5">Loading completed students…</GlassCard> : candidates.map((candidate) => <GlassCard key={`${candidate.studentId}:${candidate.departmentId}`} className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div><h2 className="font-semibold">{candidate.studentName}</h2><p className="text-xs opacity-65">{candidate.registrationNumber ?? "No registration number"} · {candidate.departmentName}</p><p className="mt-2 text-sm">Passed and completed: {candidate.levels.map((level) => `${level.code} — ${level.name}`).join(", ")}</p><p className={`mt-1 text-sm ${candidate.feesCleared ? "text-emerald-700" : "text-amber-700"}`}>Balance: {candidate.balances.length ? candidate.balances.map((balance) => `${balance.currency} ${balance.amount.toLocaleString()}`).join(" · ") : "No fee record"}</p></div>
      {!candidate.courseCompleted && <span className="rounded-full bg-amber-500/10 px-3 py-2 text-sm">Active class in this department</span>}
      {candidate.issuedCertificate ? <span className="rounded-full bg-emerald-500/10 px-3 py-2 text-sm">Issued · {candidate.issuedCertificate.certificateNumber}</span> : <button type="button" className="btn-glass rounded-xl px-4 py-2 font-semibold disabled:opacity-50" disabled={!candidate.feesCleared || !candidate.courseCompleted || busy} onClick={() => { setSelected(candidate); setConfirmed(false); }}>Review &amp; approve</button>}
    </GlassCard>)}
    {!loading && !candidates.length && <GlassCard className="p-5 opacity-75">No completed language levels with a published passing final result are ready for certificate review.</GlassCard>}
  </div>;
}
