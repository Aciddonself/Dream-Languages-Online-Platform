"use client";

import { useEffect, useState } from "react";

type RequestItem = { id: string; studentId: string; fullName: string; email: string; registrationNumber: string | null; reason: string; createdAt: string };
type Student = { id: string; fullName: string; email: string; registrationNumber: string | null; status: string; feesComplete: boolean; hasFeeSchedule: boolean; balances: { currency: string; amount: number }[]; override: { reason: string; grantedAt: string } | null };
const format = (amount: number) => new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(amount);

export function StudentAccessOverrides() {
  const [students, setStudents] = useState<Student[]>([]);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function refresh() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/finance/student-access", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load student fee access.");
      setStudents(data.students as Student[]); setRequests(data.requests as RequestItem[]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load student fee access."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);

  async function review(request: RequestItem, decision: "approve" | "reject") {
    setPending(request.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance/student-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "review_request", requestId: request.id, decision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.formErrors?.[0] ?? data.error ?? "Could not review the request.");
      setNotice(decision === "approve" ? `Learning access approved for ${request.fullName}.` : `Request declined for ${request.fullName}.`);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not review the request."); }
    finally { setPending(null); }
  }

  async function revoke(student: Student) {
    setPending(student.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance/student-access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "revoke", studentId: student.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not revoke access.");
      setNotice(`Temporary access revoked for ${student.fullName}.`); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not revoke access."); }
    finally { setPending(null); }
  }

  return <div className="space-y-5">
    <p className="text-sm opacity-70">Students keep access through their fee due date and a two day grace period. After that, only an administrator can restore access, and only after the student submits a reason for a delay.</p>
    {notice && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm">{error}</p>}
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Student requests awaiting review ({requests.length})</h2>
      {requests.length ? requests.map((request) => <article key={request.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-4"><div><strong>{request.fullName}</strong><p className="text-xs opacity-65">{request.registrationNumber ?? "No registration number"} · {request.email} · Submitted {new Date(request.createdAt).toLocaleString()}</p></div>
          <div className="flex gap-2"><button type="button" className="btn-glass px-3 py-2 text-xs font-semibold" disabled={pending === request.id} onClick={() => void review(request, "approve")}>{pending === request.id ? "Saving…" : "Approve temporary access"}</button><button type="button" className="btn-glass px-3 py-2 text-xs font-semibold" disabled={pending === request.id} onClick={() => void review(request, "reject")}>Decline</button></div>
        </div><p className="mt-3 text-sm"><strong>Student’s reason:</strong> {request.reason}</p>
      </article>) : <p className="rounded-xl border border-[var(--border)] p-4 text-sm opacity-65">No student delay requests are waiting for review.</p>}
    </section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">Student balances and approved access</h2>
      {busy ? <p className="p-4">Loading student balances…</p> : <div className="overflow-x-auto rounded-xl border border-[var(--border)]"><table className="w-full min-w-[780px] text-left text-sm"><thead><tr className="border-b border-current/10"><th className="p-3">Student</th><th className="p-3">Fee status</th><th className="p-3">Balance</th><th className="p-3">Access approval</th><th className="p-3">Action</th></tr></thead><tbody>
        {students.map((student) => <tr key={student.id} className="border-b border-current/5"><td className="p-3"><strong>{student.fullName}</strong><span className="block text-xs opacity-65">{student.registrationNumber ?? "No registration number"} · {student.email}</span></td><td className="p-3">{student.feesComplete ? "Fees complete" : student.hasFeeSchedule ? "Outstanding" : "No fee schedule"}</td><td className="p-3">{student.balances.length ? student.balances.map((item) => <span className="block" key={item.currency}>{item.currency} {format(item.amount)}</span>) : "—"}</td><td className="p-3">{student.override ? <span title={student.override.reason}>Approved · {new Date(student.override.grantedAt).toLocaleDateString()}</span> : "None"}</td><td className="p-3">{student.override ? <button type="button" className="btn-glass px-3 py-2 text-xs font-semibold" onClick={() => void revoke(student)} disabled={pending === student.id}>{pending === student.id ? "Saving…" : "Revoke access"}</button> : "—"}</td></tr>)}
        {!students.length && <tr><td colSpan={5} className="p-4 opacity-65">No active students found.</td></tr>}
      </tbody></table></div>}
    </section>
  </div>;
}
