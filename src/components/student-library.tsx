"use client";

import { useEffect, useMemo, useState } from "react";
import { GlassCard } from "@/components/ui/glass";

type Item = { id: string; title: string; description: string | null; type: string | null; createdAt: string; classId: string | null; className: string | null; departmentName: string | null; levelName: string | null; isAssignedClass: boolean };
type RequestRow = { id: string; materialId: string; status: string; requestedAt: string; expiresAt: string | null };
async function readLibraryJson(response: Response) {
  const data = await response.json().catch(() => null) as { error?: string; message?: string; items?: Item[]; requests?: RequestRow[] } | null;
  if (!data || typeof data !== "object") throw new Error(`The library service returned an unreadable response (HTTP ${response.status}). Refresh and try again.`);
  return data;
}

export function StudentLibrary({ classMaterialsAvailable }: { classMaterialsAvailable: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    setError("");
    const response = await fetch("/api/portal/library", { cache: "no-store" });
    const data = await readLibraryJson(response);
    if (!response.ok) throw new Error(data.error ?? "Could not load the library.");
    setItems(data.items ?? []); setRequests(data.requests ?? []);
  }
  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load library")); }, []);
  const filtered = useMemo(() => items.filter((item) => `${item.title} ${item.description ?? ""} ${item.departmentName ?? ""} ${item.levelName ?? ""}`.toLowerCase().includes(query.toLowerCase())), [items, query]);
  async function requestRead(item: Item) {
    setBusy(item.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/portal/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ materialId: item.id }) });
      const data = await readLibraryJson(response);
      if (!response.ok) throw new Error(data.error ?? "Could not send the borrow request.");
      setNotice(data.message ?? "Borrow request sent."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send the request."); }
    finally { setBusy(""); }
  }
  function latest(itemId: string) { return requests.find((row) => row.materialId === itemId); }
  return <div className="grid gap-4">
    <input className="glass w-full max-w-xl rounded-xl px-4 py-3" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, language, level…" aria-label="Search library" />
    {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">{notice}</p>}
    <div className="grid gap-3 md:grid-cols-2">{filtered.map((item) => {
      const access = latest(item.id); const canRead = item.isAssignedClass ? classMaterialsAvailable : (access?.status === "approved" && (!access.expiresAt || new Date(access.expiresAt) > new Date()));
      const kind = item.type?.startsWith("video/") ? "Video" : item.type?.startsWith("audio/") ? "Audio" : "PDF";
      return <GlassCard key={item.id} className="flex flex-col justify-between gap-4 p-5">
        <div><h2 className="font-semibold">{item.title}</h2><p className="mt-1 text-sm opacity-70">{item.departmentName ?? "School library"} · {item.levelName ?? item.className ?? "All levels"} · {kind}</p>{item.isAssignedClass && <p className="mt-2 w-fit rounded-full bg-emerald-600/10 px-3 py-1 text-xs font-semibold text-emerald-800">Available to your class</p>}{item.description && <p className="mt-3 text-sm">{item.description}</p>}</div>
        {canRead ? <a className="btn-glass btn-glass-primary w-fit rounded-xl px-4 py-2 font-semibold" href={`/student/library/read/${item.id}`}>Read resource</a>
          : item.isAssignedClass ? <a className="w-fit rounded-full bg-amber-500/10 px-3 py-1.5 text-sm font-semibold" href="/student/fees">Class reading is paused · View fees</a>
          : access?.status === "pending" ? <span className="w-fit rounded-full bg-amber-500/10 px-3 py-1.5 text-sm">Request awaiting approval</span>
            : <button type="button" className="btn-glass w-fit rounded-xl px-4 py-2 font-semibold" disabled={busy === item.id} onClick={() => void requestRead(item)}>{busy === item.id ? "Requesting…" : "Request to borrow / read"}</button>}
      </GlassCard>;
    })}</div>
    {!filtered.length && <GlassCard className="p-5 opacity-70">No library resources match this search.</GlassCard>}
    <p className="text-xs opacity-60">The library viewer provides time-limited, read-only access through the portal. Browser and screen capture cannot be technically prevented for content displayed on a device.</p>
  </div>;
}
