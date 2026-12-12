"use client";

import { useEffect, useState } from "react";
type Session = { id: string; title: string; startsAt: string; endsAt: string; meetUrl: string | null; room: string | null; classId: string | null; className: string | null; teacherId: string | null; teacherName: string | null; teacherEmail: string | null };
export function SessionApprovalQueue() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function refresh() {
    setBusy(true); setError("");
    try { const response = await fetch("/api/academic/sessions/approvals", { cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Could not load pending timetables."); setSessions(data.sessions as Session[]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load pending timetables."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function decide(session: Session, decision: "approve" | "reject") {
    const prompt = decision === "approve"
      ? `Approve “${session.title}” and publish it to ${session.className ?? "its assigned class"}? Enrolled students will be notified.`
      : `Decline “${session.title}”? It will remain hidden from students and the public timetable.`;
    if (!window.confirm(prompt)) return;
    setPending(session.id); setError(""); setNotice("");
    try { const response = await fetch("/api/academic/sessions/approvals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: session.id, decision }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Could not update timetable."); setNotice(decision === "approve" ? `${session.title} is published to ${session.className ?? "its assigned class"}.` : `${session.title} was declined.`); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update timetable."); }
    finally { setPending(""); }
  }
  return <div className="space-y-4">
    <p className="text-sm opacity-70">Teacher timetables remain private until approved. Approval publishes the session only to the students enrolled in that class and sends them a portal notification.</p>
    {notice && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm">{notice}</p>}{error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm">{error}</p>}
    {busy ? <p className="p-4">Loading timetable requests…</p> : sessions.length ? sessions.map((session) => <article key={session.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-semibold">{session.title}</h2><p className="text-sm opacity-70">{session.className ?? "Class unavailable"} · {session.teacherName ?? session.teacherEmail ?? "Teacher"}</p><p className="mt-1 text-sm">{new Date(session.startsAt).toLocaleString("en-UG", { timeZone: "Africa/Kampala" })} to {new Date(session.endsAt).toLocaleTimeString("en-UG", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit" })} EAT</p>{session.room && <p className="text-sm opacity-70">{session.room}</p>}{session.meetUrl && <a className="text-sm underline" href={session.meetUrl} target="_blank" rel="noreferrer">Open meeting link</a>}</div>
        <div className="flex gap-2"><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={pending === session.id} onClick={() => void decide(session, "approve")}>{pending === session.id ? "Saving…" : "Approve and publish"}</button><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={pending === session.id} onClick={() => void decide(session, "reject")}>Decline</button></div>
      </div>
    </article>) : <p className="rounded-xl border border-[var(--border)] p-5 text-sm opacity-70">No teacher timetables are waiting for approval.</p>}
  </div>;
}
