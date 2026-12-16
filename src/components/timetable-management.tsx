"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { TeacherMeetingLink } from "@/components/teacher-meeting-link";
import { formatTimetableDate, formatTimetableDateTime } from "@/lib/timetable-date-format";

export type ManagedSession = {
  id: string; scheduleGroupId?: string | null; title: string; startsAt: string; endsAt: string; room: string | null; meetUrl: string | null; deliveryMode: "online" | "physical";
  classId: string | null; className: string | null; teacherName: string | null; publicationStatus: string;
  scheduleType?: string; scheduleStartDate?: string | null; scheduleEndDate?: string | null; repeatDays?: number[];
};
export type ManagedClass = { id: string; name: string; teacherName: string | null };

const timezone = "Africa/Kampala";
function dateInput(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function timeInput(value: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}
function eatDateTime(date: string, time: string, addMinutes = 0) {
  const [hour, minute] = time.split(":").map(Number);
  const value = new Date(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+03:00`);
  return new Date(value.getTime() + addMinutes * 60_000).toISOString();
}

export function TimetableManagement({ sessions, classes }: { sessions: ManagedSession[]; classes: ManagedClass[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filterClassId, setFilterClassId] = useState("");

  async function save(session: ManagedSession, form: FormData) {
    const classId = String(form.get("classId") ?? "");
    const className = classes.find((item) => item.id === classId)?.name ?? "selected class";
    const publicationStatus = String(form.get("publicationStatus")) as "published" | "unpublished";
    const message = publicationStatus === "published"
      ? `Publish this schedule to ${className}'s student and teacher portals only? It will not be visible on the public website.`
      : `Hide this schedule from ${className}'s student and teacher portals?`;
    if (!window.confirm(message)) return;
    setBusy(session.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/academic/sessions/${session.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        title: form.get("title"), classId,
        startsAt: eatDateTime(String(form.get("date")), String(form.get("time"))),
        endsAt: eatDateTime(String(form.get("date")), String(form.get("time")), Number(form.get("durationMinutes"))),
        durationMinutes: Number(form.get("durationMinutes")), room: form.get("room"), deliveryMode: form.get("deliveryMode"), publicationStatus,
      }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not update timetable.");
      setNotice(publicationStatus === "published" ? "Class timetable published to its assigned class." : "Class timetable hidden from the assigned class portals.");
      setEditing(""); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update timetable."); }
    finally { setBusy(""); }
  }

  async function remove(session: ManagedSession) {
    const target = session.scheduleGroupId ? "the entire level timetable, including its repeated classes, exam, and report-back entry" : "this timetable entry";
    if (!window.confirm("Delete " + target + " for “" + session.title + "” from the assigned class portals? Entries with attendance records will be hidden and retained for audit.")) return;
    setBusy(session.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/academic/sessions/${session.id}`, { method: "DELETE" });
      const data = await response.json() as { error?: string; preservedForAttendance?: boolean; deletedEntries?: number; archivedEntries?: number; deletedPlan?: boolean };
      if (!response.ok) throw new Error(data.error ?? "Could not remove timetable.");
      setNotice(data.deletedPlan
        ? "Timetable plan removed from assigned class portals: " + (data.deletedEntries ?? 0) + " entries deleted" + (data.archivedEntries ? " and " + data.archivedEntries + " retained for attendance history" : "") + "."
        : data.preservedForAttendance ? "Removed from assigned class portals. The record remains archived for attendance history." : "Class timetable deleted from the assigned portals.");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete timetable."); }
    finally { setBusy(""); }
  }

  const visibleSessions = filterClassId ? sessions.filter((session) => session.classId === filterClassId) : sessions;
  return <section className="space-y-3">
    {classes.length > 1 && <label className="grid max-w-md gap-1 text-sm font-semibold">Filter by class and assigned teacher<select className="glass rounded-xl px-3 py-2" value={filterClassId} onChange={(event) => setFilterClassId(event.target.value)}><option value="">All classes</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.teacherName ?? "Teacher not named"}</option>)}</select></label>}
    {notice && <p className="rounded-xl bg-emerald-500/10 p-3 text-sm" role="status">{notice}</p>}
    {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm" role="alert">{error}</p>}
    {visibleSessions.length ? visibleSessions.map((session) => {
      const date = dateInput(session.startsAt); const time = timeInput(session.startsAt);
      const duration = Math.max(30, Math.round((new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60_000));
      const ended = new Date(session.endsAt) < new Date();
      return <article key={session.id} className="rounded-2xl border border-[var(--border)] p-4">
        {editing === session.id ? <form className="grid gap-3 md:grid-cols-2" action={(form) => void save(session, form)}>
          <label className="grid gap-1 text-sm font-semibold">Title<input className="glass rounded-xl px-3 py-2" name="title" defaultValue={session.title} required maxLength={160} /></label>
          <label className="grid gap-1 text-sm font-semibold">Dedicated class<select className="glass rounded-xl px-3 py-2" name="classId" defaultValue={session.classId ?? ""} required>{classes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.teacherName ?? "Teacher not named"}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">Date<input className="glass rounded-xl px-3 py-2" type="date" name="date" defaultValue={date} required /></label>
          <label className="grid gap-1 text-sm font-semibold">Start time<input className="glass rounded-xl px-3 py-2" type="time" name="time" min="08:00" max="19:30" step={900} defaultValue={time} required /></label>
          <label className="grid gap-1 text-sm font-semibold">Duration<select className="glass rounded-xl px-3 py-2" name="durationMinutes" defaultValue={duration}>{[60, 90, 120, 150, 180, 240].map((value) => <option key={value} value={value}>{value / 60} {value === 60 ? "hour" : "hours"}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">Class format<select className="glass rounded-xl px-3 py-2" name="deliveryMode" defaultValue={session.deliveryMode}><option value="physical">Physical</option><option value="online">Online</option></select></label>
          <label className="grid gap-1 text-sm font-semibold">Room or location<input className="glass rounded-xl px-3 py-2" name="room" defaultValue={session.room ?? ""} maxLength={160} /></label>
          <label className="grid gap-1 text-sm font-semibold">Class portal visibility<select className="glass rounded-xl px-3 py-2" name="publicationStatus" defaultValue={session.publicationStatus === "published" ? "published" : "unpublished"}><option value="published">Visible to assigned class</option><option value="unpublished">Hidden from assigned class</option></select></label>
          <div className="flex items-end gap-2"><button className="btn-glass rounded-xl px-4 py-2 font-semibold" disabled={busy === session.id}>{busy === session.id ? "Saving…" : "Save timetable"}</button><button className="btn-glass rounded-xl px-4 py-2" type="button" onClick={() => setEditing("")}>Cancel</button></div>
        </form> : <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><h3 className="font-semibold">{session.title}</h3><p className="text-sm opacity-70">{session.className ?? "Class missing"} · {session.teacherName ?? "Teacher missing"} · {formatTimetableDateTime(session.startsAt)} to {formatTimetableDateTime(session.endsAt)} EAT</p>{session.scheduleType && session.scheduleType !== "class" && <p className="mt-1 text-xs font-bold">{session.scheduleType === "exam" ? "Level exam" : "Next-level report-back"}</p>}{session.scheduleType === "class" && session.scheduleStartDate && session.scheduleEndDate && <p className="mt-1 text-xs opacity-70">Level period {formatTimetableDate(session.scheduleStartDate)} to {formatTimetableDate(session.scheduleEndDate)} · {session.repeatDays?.map((day) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]).join(", ")}</p>}<p className="mt-1 text-xs font-semibold">{session.deliveryMode === "online" ? "Online class" : "Physical class"}{session.room ? ` · ${session.room}` : ""}{session.deliveryMode === "online" && session.meetUrl ? " · Google Meet added" : session.deliveryMode === "online" ? " · Meet link not added yet" : ""}</p><p className={`mt-1 text-xs font-bold ${session.publicationStatus === "published" ? "text-emerald-700" : "text-amber-700"}`}>{session.publicationStatus === "published" ? "Visible to assigned class portals" : `Hidden · ${session.publicationStatus}`}{ended ? " · ended" : ""}</p></div>
          <div className="flex gap-2"><button type="button" disabled={busy === session.id || ended} title={ended ? "Past sessions are read only" : "Edit class, time, duration, link or publication"} className="btn-glass rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-40" onClick={() => { setError(""); setEditing(session.id); }}>Edit</button><button type="button" disabled={busy === session.id} className="btn-glass rounded-xl border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-40" onClick={() => void remove(session)}>{busy === session.id ? "Working…" : session.scheduleGroupId ? "Delete timetable plan" : "Delete timetable"}</button></div>
        </div>}
        {!editing && session.deliveryMode === "online" && !session.meetUrl && <TeacherMeetingLink sessionId={session.id} />}
      </article>;
    }) : <p className="rounded-xl border border-[var(--border)] p-4 text-sm opacity-70">No timetable entries exist yet.</p>}
  </section>;
}
