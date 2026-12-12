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
  const [showSamples, setShowSamples] = useState(true);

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
    <GlassCard className="overflow-hidden p-0" strong>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--brand-primary)]/10 px-5 py-4">
        <div><h2 className="font-semibold">Certificate samples</h2><p className="text-xs opacity-65">Preview the certificate and completion letter before issuing one.</p></div>
        <button type="button" className="btn-glass rounded-xl px-3 py-2 text-sm" onClick={() => setShowSamples((value) => !value)}>{showSamples ? "Hide samples" : "Show samples"}</button>
      </div>
      {showSamples && <div className="grid gap-4 bg-[var(--surface-2)]/40 p-4 lg:grid-cols-2">
        <article className="relative mx-auto w-full max-w-[680px] overflow-hidden rounded-xl border-[5px] border-double border-[#173f8a] bg-[#fffdf7] p-5 text-center shadow-md sm:p-8">
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden"><span className="rotate-[-24deg] text-5xl font-black tracking-[0.2em] text-[#173f8a]/[0.06] sm:text-7xl">SAMPLE</span></div>
          <div className="relative border border-[#cfa43b] p-4 sm:p-6">
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#173f8a]">Dream Languages Uganda</div>
            <div className="mt-1 text-[9px] text-slate-500">Dream Languages And Adult Literacy Uganda Limited</div>
            <div className="mx-auto my-4 h-px w-2/3 bg-[#cfa43b]" />
            <h3 className="font-serif text-xl font-bold text-[#173f8a] sm:text-3xl">CERTIFICATE OF COMPLETION</h3>
            <p className="mt-4 text-xs text-slate-600 sm:text-sm">This certifies that</p>
            <p className="mt-1 font-serif text-xl font-semibold text-slate-800 sm:text-2xl">STUDENT NAME</p>
            <p className="mt-3 text-xs leading-5 text-slate-700 sm:text-sm">has successfully completed the <strong>German Language</strong> programme<br className="hidden sm:block"/> covering <strong>A1, A2, B1, B2, C1 and C2</strong>.</p>
            <div className="mt-5 flex items-end justify-between gap-3 text-left text-[9px] text-slate-600 sm:text-xs"><span>Certificate No.<br/><strong className="text-[#173f8a]">DLA-CERT-2026-SAMPLE</strong></span><span className="h-12 w-12 border border-[#173f8a]/30 bg-white p-1 text-center text-[7px] leading-3 text-[#173f8a]">QR<br/>VERIFY<br/>SAMPLE</span><span className="text-right">Issued: 12 Dec 2026<br/><strong>Dream Languages Uganda</strong></span></div>
          </div>
        </article>
        <article className="relative mx-auto w-full max-w-[680px] overflow-hidden rounded-xl border border-[#cfa43b]/70 bg-[#fffdf7] p-5 shadow-md sm:p-7">
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden"><span className="rotate-[-24deg] text-5xl font-black tracking-[0.2em] text-[#173f8a]/[0.06] sm:text-7xl">SAMPLE</span></div>
          <div className="relative">
            <div className="border-b-2 border-[#173f8a] pb-3"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#173f8a]">Dream Languages Uganda</p><h3 className="mt-1 font-serif text-lg font-bold text-slate-800 sm:text-2xl">Course Completion &amp; Fee Clearance</h3><p className="mt-1 text-[9px] text-slate-500 sm:text-xs">OFFICIAL CONFIRMATION LETTER · SAMPLE PREVIEW</p></div>
            <p className="mt-4 text-xs leading-5 text-slate-700 sm:text-sm">To whom it may concern, this letter confirms that <strong>STUDENT NAME</strong> (Registration No. <strong>DLA/2026/REG/0000</strong>) completed the <strong>German Language</strong> course at Dream Languages Uganda, achieving the levels listed below. DLA records show the course fees cleared with a zero balance when this letter was approved.</p>
            <div className="my-4 grid grid-cols-2 gap-2 text-[10px] sm:text-xs"><div className="rounded-lg bg-[#173f8a]/5 p-3"><span className="text-slate-500">Completed levels</span><br/><strong className="text-[#173f8a]">A1 · A2 · B1 · B2 · C1 · C2</strong></div><div className="rounded-lg bg-[#173f8a]/5 p-3"><span className="text-slate-500">Fee status at approval</span><br/><strong className="text-emerald-800">CLEARED · UGX 0 BALANCE</strong></div></div>
            <p className="text-xs leading-5 text-slate-700 sm:text-sm">This confirmation is issued from the official DLA student record for academic and verification purposes. The QR code on the issued document links to its verification record.</p>
            <div className="mt-5 flex items-end justify-between gap-3 border-t border-[#cfa43b]/60 pt-3 text-[9px] text-slate-600 sm:text-xs"><span>Issued: 12 Dec 2026<br/>Letter No. DLA-COMP-2026-SAMPLE</span><span className="text-right">Authorised by DLA Administration<br/><strong className="text-[#173f8a]">Dream Languages Uganda</strong></span></div>
          </div>
        </article>
      </div>}
    </GlassCard>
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
