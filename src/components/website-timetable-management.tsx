"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatTimetableDateTime } from "@/lib/timetable-date-format";

export type WebsiteTimetableEntry = {
  id: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  location: string | null;
  deliveryMode: string;
  status: string;
};

const timezone = "Africa/Kampala";
function dateTimeInput(value?: string) {
  if (!value) return { date: "", time: "" };
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const get = (name: string) => parts.find((part) => part.type === name)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
function kampalaDateTime(date: FormDataEntryValue | null, time: FormDataEntryValue | null) {
  const d = String(date ?? ""); const t = String(time ?? "");
  return d && t ? new Date(`${d}T${t}:00+03:00`).toISOString() : "";
}
function payload(form: FormData) {
  return {
    title: form.get("title"),
    description: form.get("description") || null,
    startsAt: kampalaDateTime(form.get("startDate"), form.get("startTime")),
    endsAt: kampalaDateTime(form.get("endDate"), form.get("endTime")),
    location: form.get("location") || null,
    deliveryMode: form.get("deliveryMode"),
    status: form.get("status"),
  };
}

export function WebsiteTimetableManagement({ entries }: { entries: WebsiteTimetableEntry[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function save(event: FormEvent<HTMLFormElement>, entry?: WebsiteTimetableEntry) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = payload(new FormData(form));
    if (values.status === "published" && !window.confirm("Publish this independent website timetable entry? It will be visible to all website visitors, not assigned class students only.")) return;
    setBusy(entry?.id ?? "new"); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/cms/timetable", {
        method: entry ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry ? { ...values, id: entry.id } : values),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not save the website timetable entry.");
      setNotice(entry ? "Website timetable entry updated." : "Website timetable entry created.");
      setEditing("");
      if (!entry) form.reset();
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the website timetable entry."); }
    finally { setBusy(""); }
  }

  async function remove(entry: WebsiteTimetableEntry) {
    if (!window.confirm(`Delete “${entry.title}” from the public website timetable?`)) return;
    setBusy(entry.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/cms/timetable", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: entry.id }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not delete the website timetable entry.");
      setNotice("Website timetable entry deleted.");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete the website timetable entry."); }
    finally { setBusy(""); }
  }

  function editor(entry?: WebsiteTimetableEntry) {
    const start = dateTimeInput(entry?.startsAt);
    const end = dateTimeInput(entry?.endsAt);
    return <form onSubmit={(event) => void save(event, entry)} className="grid gap-3 rounded-xl border border-[var(--border)] p-4 md:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold md:col-span-2">Website event or timetable title
        <input className="glass rounded-xl px-3 py-2" name="title" defaultValue={entry?.title ?? ""} maxLength={180} required placeholder="e.g. German A1 public intake orientation" />
      </label>
      <label className="grid gap-1 text-sm font-semibold md:col-span-2">Public description
        <textarea className="glass min-h-20 rounded-xl px-3 py-2" name="description" defaultValue={entry?.description ?? ""} maxLength={4000} placeholder="Details visitors should know" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Start date<input className="glass rounded-xl px-3 py-2" type="date" name="startDate" defaultValue={start.date} required /></label>
      <label className="grid gap-1 text-sm font-semibold">Start time (East Africa Time)<input className="glass rounded-xl px-3 py-2" type="time" name="startTime" defaultValue={start.time} required /></label>
      <label className="grid gap-1 text-sm font-semibold">End date<input className="glass rounded-xl px-3 py-2" type="date" name="endDate" defaultValue={end.date} required /></label>
      <label className="grid gap-1 text-sm font-semibold">End time (East Africa Time)<input className="glass rounded-xl px-3 py-2" type="time" name="endTime" defaultValue={end.time} required /></label>
      <label className="grid gap-1 text-sm font-semibold">Location or meeting details<input className="glass rounded-xl px-3 py-2" name="location" defaultValue={entry?.location ?? ""} maxLength={200} /></label>
      <label className="grid gap-1 text-sm font-semibold">Format<select className="glass rounded-xl px-3 py-2" name="deliveryMode" defaultValue={entry?.deliveryMode ?? "physical"}><option value="physical">In person</option><option value="online">Online</option></select></label>
      <label className="grid gap-1 text-sm font-semibold">Website visibility<select className="glass rounded-xl px-3 py-2" name="status" defaultValue={entry?.status ?? "draft"}><option value="draft">Draft</option><option value="published">Publish on website</option><option value="unpublished">Hide from website</option><option value="archived">Archive</option></select></label>
      <div className="flex items-end gap-2"><button className="btn-glass btn-glass-primary rounded-xl px-4 py-2 font-semibold" disabled={busy === (entry?.id ?? "new")}>{busy === (entry?.id ?? "new") ? "Saving…" : entry ? "Save website entry" : "Add website entry"}</button>{entry && <button type="button" className="btn-glass rounded-xl px-4 py-2" onClick={() => setEditing("")}>Cancel</button>}</div>
    </form>;
  }

  return <section className="space-y-4">
    <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 text-sm">These entries are managed for the public website only. Class timetables remain private to their assigned classes and are managed under Academic Timetable.</div>
    {notice && <p className="rounded-xl bg-emerald-500/10 p-3 text-sm" role="status">{notice}</p>}
    {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm" role="alert">{error}</p>}
    <div className="rounded-xl border border-[var(--border)] p-4"><h3 className="mb-3 font-semibold">Add a public timetable entry</h3>{editor()}</div>
    {entries.length ? entries.map((entry) => <article key={entry.id} className="rounded-xl border border-[var(--border)] p-4">
      {editing === entry.id ? editor(entry) : <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="font-semibold">{entry.title}</h3><p className="text-sm opacity-70">{formatTimetableDateTime(entry.startsAt)} – {formatTimetableDateTime(entry.endsAt)} EAT{entry.location ? ` · ${entry.location}` : ""} · {entry.deliveryMode === "online" ? "Online" : "In person"}</p>{entry.description && <p className="mt-1 whitespace-pre-wrap text-sm">{entry.description}</p>}<span className="mt-2 inline-flex rounded-full border border-[var(--border)] px-2 py-1 text-xs font-semibold">{entry.status}</span></div>
        <div className="flex gap-2"><button type="button" className="btn-glass rounded-xl px-3 py-2 text-sm font-semibold" onClick={() => setEditing(entry.id)}>Edit</button><button type="button" disabled={busy === entry.id} className="btn-glass rounded-xl border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-700" onClick={() => void remove(entry)}>{busy === entry.id ? "Deleting…" : "Delete"}</button></div>
      </div>}
    </article>) : <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm opacity-70">No website timetable entries yet.</p>}
  </section>;
}
