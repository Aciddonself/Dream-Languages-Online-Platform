"use client";

import { useEffect, useState } from "react";
import { formatTimetableDate, formatTimetableDateTime } from "@/lib/timetable-date-format";
type Schedule = {
  proposalId: string; scheduleGroupId: string | null; legacySessionId: string;
  title: string; startsAt: string; endsAt: string; classId: string | null; className: string | null;
  teacherId: string | null; teacherName: string | null; teacherEmail: string | null;
  scheduleStartDate: string | null; scheduleEndDate: string | null; repeatDays: number[];
  sessionCount: number; exam: { startsAt: string; endsAt: string } | null;
  reportBack: { startsAt: string; endsAt: string } | null;
  room: string | null; deliveryMode: string; meetUrl: string | null;
};
const weekdays = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"]] as const;
const date = (value?: string | null) => value ? new Date(value).toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" }) : "";
const time = (value?: string | null) => value ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value)) : "09:00";

export function SessionApprovalQueue() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState("");
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [days, setDays] = useState<number[]>([]);
  async function refresh() {
    setBusy(true); setError("");
    try { const response = await fetch("/api/academic/sessions/approvals", { cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Could not load pending timetables."); setSchedules(data.schedules as Schedule[]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load pending timetables."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function decide(schedule: Schedule, decision: "approve" | "reject" | "adjust_and_approve", form?: HTMLFormElement) {
    const details = form ? new FormData(form) : null;
    if (decision !== "adjust_and_approve" && !window.confirm(decision === "approve" ? `Approve the full timetable for ${schedule.className ?? "this class"}, including its exam and report-back dates?` : `Decline the full timetable for ${schedule.className ?? "this class"}?`)) return;
    setPending(schedule.proposalId); setError(""); setNotice("");
    try {
      const body = {
        scheduleGroupId: schedule.scheduleGroupId || undefined,
        sessionId: schedule.scheduleGroupId ? undefined : schedule.legacySessionId,
        decision,
        ...(details ? {
          startDate: details.get("startDate"), endDate: details.get("endDate"), startTime: details.get("startTime"),
          repeatDays: days, examDate: details.get("examDate"), examTime: details.get("examTime"), reportBackTime: details.get("reportBackTime"), note: details.get("note"),
          room: details.get("room"), deliveryMode: details.get("deliveryMode"),
        } : {}),
      };
      const response = await fetch("/api/academic/sessions/approvals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error?.formErrors?.[0] ?? data.error ?? "Could not update timetable.");
      setNotice(decision === "reject" ? `The timetable for ${schedule.className ?? "the class"} was declined.` : decision === "adjust_and_approve" ? `The timetable for ${schedule.className ?? "the class"} was adjusted and published.` : `The timetable for ${schedule.className ?? "the class"} was approved and published.`);
      setEditing(""); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update timetable."); }
    finally { setPending(""); }
  }
  return <div className="space-y-4">
    <p className="text-sm opacity-70">Each request is grouped as one level plan. Approve it as submitted, revise the dates or weekdays and approve, or decline. Students see the timetable only after approval.</p>
    {notice && <p role="status" className="rounded-xl bg-emerald-500/10 p-3 text-sm">{notice}</p>}{error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm">{error}</p>}
    {busy ? <p className="p-4">Loading timetable requests…</p> : schedules.length ? schedules.map((schedule) => <article key={schedule.proposalId} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h2 className="font-semibold">{schedule.title}</h2><p className="text-sm opacity-70">{schedule.className ?? "Class unavailable"} · {schedule.teacherName ?? schedule.teacherEmail ?? "Teacher"}</p>
        <p className="mt-1 text-sm">{schedule.scheduleStartDate && schedule.scheduleEndDate ? `${formatTimetableDate(schedule.scheduleStartDate)} to ${formatTimetableDate(schedule.scheduleEndDate)}` : formatTimetableDateTime(schedule.startsAt)} · {schedule.sessionCount} two-hour teaching sessions</p>
        {schedule.repeatDays?.length > 0 && <p className="text-sm">{schedule.repeatDays.map((day) => weekdays.find(([value]) => value === day)?.[1]).filter(Boolean).join(", ")}</p>}
        {schedule.exam && <p className="text-sm font-medium">Exam: {formatTimetableDateTime(schedule.exam.startsAt)} EAT</p>}
        {schedule.reportBack && <p className="text-sm font-medium">Report back for next level: {formatTimetableDateTime(schedule.reportBack.startsAt)} EAT</p>}
        <p className="text-xs opacity-70">{schedule.deliveryMode === "online" ? "Online" : "Physical"}{schedule.room ? ` · ${schedule.room}` : ""}</p>{schedule.meetUrl && <a className="text-sm underline" href={schedule.meetUrl} target="_blank" rel="noreferrer">Open meeting link</a>}</div>
        <div className="flex flex-wrap gap-2"><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={pending === schedule.proposalId} onClick={() => void decide(schedule, "approve")}>Approve and publish</button><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={pending === schedule.proposalId || !schedule.scheduleGroupId} onClick={() => { setDays(schedule.repeatDays?.length ? schedule.repeatDays : [1, 2, 3, 4, 5]); setEditing(editing === schedule.proposalId ? "" : schedule.proposalId); }}>Adjust timetable</button><button className="btn-glass px-4 py-2 text-sm font-semibold" disabled={pending === schedule.proposalId} onClick={() => void decide(schedule, "reject")}>Decline</button></div>
      </div>
      {editing === schedule.proposalId && <form className="mt-4 grid gap-3 rounded-xl border border-white/15 p-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void decide(schedule, "adjust_and_approve", event.currentTarget); }}>
        <h3 className="font-semibold md:col-span-2">Adjust dates and publish</h3>
        <label className="grid gap-1 text-sm">Level starts<input required type="date" name="startDate" defaultValue={schedule.scheduleStartDate ?? date(schedule.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Level ends<input required type="date" name="endDate" defaultValue={schedule.scheduleEndDate ?? date(schedule.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Daily start time<input required type="time" name="startTime" min="08:00" max="18:00" defaultValue={time(schedule.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Exam date<input required type="date" name="examDate" defaultValue={date(schedule.exam?.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Exam time<input required type="time" name="examTime" min="08:00" max="18:00" defaultValue={time(schedule.exam?.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Report-back time (date is one week after exam)<input required type="time" name="reportBackTime" min="08:00" max="18:00" defaultValue={time(schedule.reportBack?.startsAt)} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Class format<select name="deliveryMode" defaultValue={schedule.deliveryMode} className="glass min-w-0 rounded-xl px-3 py-2"><option value="physical">Physical</option><option value="online">Online</option></select></label>
        <label className="grid gap-1 text-sm">Room or online location<input name="room" maxLength={160} defaultValue={schedule.room ?? ""} className="glass min-w-0 rounded-xl px-3 py-2" /></label>
        <fieldset className="grid gap-2 md:col-span-2"><legend className="text-sm font-semibold">Teaching weekdays</legend><div className="flex flex-wrap gap-2">{weekdays.map(([day, label]) => <label key={day} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm"><input type="checkbox" checked={days.includes(day)} onChange={(event) => setDays((current) => event.target.checked ? [...current, day].sort() : current.filter((item) => item !== day))} />{label}</label>)}</div></fieldset>
        <label className="grid gap-1 text-sm md:col-span-2">Reviewer note (optional)<textarea name="note" maxLength={500} className="glass rounded-xl px-3 py-2" /></label>
        <div className="flex flex-wrap gap-2 md:col-span-2"><button disabled={pending === schedule.proposalId || !days.length} className="btn-glass btn-glass-primary px-4 py-2 font-semibold">{pending === schedule.proposalId ? "Publishing…" : "Save adjustments and publish"}</button><button type="button" className="btn-glass px-4 py-2" onClick={() => setEditing("")}>Cancel</button></div>
      </form>}
    </article>) : <p className="rounded-xl border border-[var(--border)] p-5 text-sm opacity-70">No teacher timetables are waiting for approval.</p>}
  </div>;
}
