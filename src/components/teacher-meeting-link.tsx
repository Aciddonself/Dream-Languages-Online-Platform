"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function TeacherMeetingLink({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [meetUrl, setMeetUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch("/api/academic/sessions/" + sessionId + "/meeting", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetUrl }) });
      const data = await response.json().catch(() => ({})) as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not attach this meeting link.");
      setMessage(data.message ?? "Google Meet link saved."); setMeetUrl(""); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the link."); }
    finally { setBusy(false); }
  }

  return <form onSubmit={(event) => void save(event)} className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
    <label className="grid gap-1 text-xs font-semibold">Attach the Google Meet link to this online class
      <input type="url" required value={meetUrl} onChange={(event) => setMeetUrl(event.target.value)} placeholder="https://meet.google.com/..." className="glass rounded-lg px-3 py-2 text-sm" />
    </label>
    <div className="flex items-end gap-2"><a href="https://meet.google.com/new" target="_blank" rel="noreferrer" className="btn-glass rounded-lg px-3 py-2 text-xs font-semibold">Schedule Meet ↗</a><button disabled={busy || !meetUrl.trim()} className="btn-glass btn-glass-primary rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50">{busy ? "Saving…" : "Attach link"}</button></div>
    {message && <p role="status" className="text-xs text-emerald-700 sm:col-span-2">{message}</p>}{error && <p role="alert" className="text-xs text-red-600 sm:col-span-2">{error}</p>}
  </form>;
}