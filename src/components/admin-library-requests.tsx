"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass";

type RequestRow = { id: string; status: string; requestedAt: string; expiresAt: string | null; title: string; className: string | null; department: string | null; firstName: string | null; lastName: string | null; registrationNumber: string | null };
async function readLibraryJson(response: Response) {
  const data = await response.json().catch(() => null) as { error?: string; message?: string; requests?: RequestRow[] } | null;
  if (!data || typeof data !== "object") throw new Error(`The library service returned an unreadable response (HTTP ${response.status}). Refresh and try again.`);
  return data;
}
export function AdminLibraryRequests() {
  const [rows, setRows] = useState<RequestRow[]>([]); const [busy, setBusy] = useState(""); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  async function load() { setError(""); const response = await fetch("/api/admin/library", { cache: "no-store" }); const data = await readLibraryJson(response); if (!response.ok) throw new Error(data.error ?? "Could not load requests."); setRows(data.requests ?? []); }
  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load requests.")); }, []);
  async function review(row: RequestRow, decision: "approved" | "rejected") { setBusy(row.id); setError(""); setNotice(""); try { const response = await fetch("/api/admin/library", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: row.id, decision }) }); const data = await readLibraryJson(response); if (!response.ok) throw new Error(data.error ?? "Could not review request."); setNotice(data.message ?? "Request reviewed."); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not review request."); } finally { setBusy(""); } }
  return <div className="grid gap-3">{error && <p role="alert" className="rounded-xl bg-red-500/10 p-3">{error}</p>}{notice && <p role="status" className="rounded-xl bg-emerald-500/10 p-3">{notice}</p>}
    {rows.map((row) => <GlassCard key={row.id} className="flex flex-wrap items-center justify-between gap-4 p-4"><div><strong>{row.firstName} {row.lastName}</strong><span className="ml-2 text-xs opacity-65">{row.registrationNumber ?? "No registration number"}</span><p className="mt-1 text-sm">Request to read: <strong>{row.title}</strong></p><p className="text-xs opacity-65">{row.department ?? "School library"} · {row.className ?? "All levels"} · Requested {new Date(row.requestedAt).toLocaleDateString()}</p></div><div className="flex items-center gap-2">{row.status === "pending" ? <><button className="btn-glass rounded-xl px-3 py-2 text-sm" disabled={busy === row.id} onClick={() => void review(row, "approved")}>Approve 30-day read</button><button className="btn-glass rounded-xl px-3 py-2 text-sm" disabled={busy === row.id} onClick={() => void review(row, "rejected")}>Decline</button></> : <span className="rounded-full bg-[var(--surface)] px-3 py-1 text-sm capitalize">{row.status}{row.expiresAt && row.status === "approved" ? ` · until ${new Date(row.expiresAt).toLocaleDateString()}` : ""}</span>}</div></GlassCard>)}
    {!rows.length && <GlassCard className="p-5 opacity-70">No borrowing requests yet.</GlassCard>}</div>;
}
