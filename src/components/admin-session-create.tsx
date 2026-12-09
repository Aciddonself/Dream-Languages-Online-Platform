"use client";

import { useState, useId } from "react";
import { GlassButton, GlassInput } from "@/components/ui/glass";

export type DepartmentOption = {
  id: string;
  name: string;
  code: string;
  flagEmoji?: string | null;
};

export type ClassOption = {
  id: string;
  name: string;
  departmentId?: string | null;
  teacherName?: string | null;
};

interface AdminSessionCreateProps {
  departments?: DepartmentOption[];
  classes: ClassOption[];
  classRequired?: boolean;
  onSuccess?: () => void;
}

export function AdminSessionCreate({
  departments = [],
  classes,
  classRequired = false,
  onSuccess,
}: AdminSessionCreateProps) {
  const formId = useId();
  const [selectedDeptId, setSelectedDeptId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [selectedClassId, setSelectedClassId] = useState(classes.length === 1 ? classes[0].id : "");
  const [sessionDate, setSessionDate] = useState("");
  const [sessionStartTime, setSessionStartTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [room, setRoom] = useState("Google Meet Online Class");
  const [meetUrl, setMeetUrl] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [recurrenceCount, setRecurrenceCount] = useState(8);
  const [publishToWebsite, setPublishToWebsite] = useState(true);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [createdMeetUrl, setCreatedMeetUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const endTimeLabel = sessionDate && sessionStartTime
    ? new Intl.DateTimeFormat("en-UG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Kampala" })
      .format(new Date(toKampalaDateTime(sessionDate, sessionStartTime, durationMinutes)))
    : "two hours after the selected start time";

  // Filter classes by selected department
  const filteredClasses = selectedDeptId
    ? classes.filter((c) => c.departmentId === selectedDeptId)
    : classes;

  // Handle department change
  function handleDeptChange(deptId: string) {
    setSelectedDeptId(deptId);
    setSelectedClassId("");
    const dept = departments.find((d) => d.id === deptId);
    if (dept && !title) {
      setTitle(`${dept.flagEmoji ?? ""} ${dept.name} Live Class`.trim());
    }
  }

  function toKampalaDateTime(date: string, time: string, addMinutes = 0) {
    if (!date || !time) return "";
    const [hour, minute] = time.split(":").map(Number);
    const totalMinutes = hour * 60 + minute + addMinutes;
    const normalizedHour = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const normalizedMinute = String(totalMinutes % 60).padStart(2, "0");
    return new Date(`${date}T${normalizedHour}:${normalizedMinute}:00+03:00`).toISOString();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setCreatedMeetUrl("");
    if (classRequired && !selectedClassId) {
      setError(classes.length
        ? "Choose one of your assigned classes before scheduling."
        : "No class is assigned to your account yet. Ask an administrator to assign your teacher account to a class in Admin → Users.");
      return;
    }
    if (!sessionDate || !sessionStartTime) {
      setError("Choose a class date, start time, and duration.");
      return;
    }
    if (!classRequired && !window.confirm(publishToWebsite
      ? "Publish this timetable on the public website and to students enrolled in the selected class? The assigned teacher will see it in their portal."
      : "Save this timetable hidden from the public website and student portals? You can publish it later.")) return;
    if (classRequired && !window.confirm("Submit this timetable to the administrator or Head of Academics for approval? Students see it only after approval.")) return;
    setSubmitting(true);

    try {
      const response = await fetch("/api/academic/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          classId: selectedClassId || undefined,
          departmentId: selectedDeptId || undefined,
          startsAt: toKampalaDateTime(sessionDate, sessionStartTime),
          endsAt: toKampalaDateTime(sessionDate, sessionStartTime, durationMinutes),
          room,
          meetUrl: meetUrl || undefined,
          recurring,
          recurrenceCount,
          publishToWebsite,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error?.formErrors?.[0] ?? data.error ?? "Could not create the live class session.");
        return;
      }

      setSuccess(data.createdCount > 1
        ? `${data.createdCount} weekly class sessions ${data.publicationStatus === "pending" ? "submitted for approval" : "published"}. ${data.message ?? ""}`
        : data.message ?? "Live class successfully scheduled.");

      setCreatedMeetUrl(data.session?.meetUrl ?? "");

      // Reset
      setTitle("");
      setSelectedClassId(classRequired && classes.length === 1 ? classes[0].id : "");
      setSessionDate("");
      setSessionStartTime("");
      setDurationMinutes(120);
      setMeetUrl("");

      if (onSuccess) onSuccess();
    } catch {
      setError("Unable to save the session. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
      {/* Department Filter / Selector */}
      {departments.length > 0 && (
        <div className="grid gap-1.5">
          <label htmlFor={`${formId}-dept`} className="text-xs font-semibold opacity-80">
            Language / Department
          </label>
          <select
            id={`${formId}-dept`}
            className="glass w-full rounded-xl px-3.5 py-2.5 text-sm bg-[var(--surface)] text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            value={selectedDeptId}
            onChange={(e) => handleDeptChange(e.target.value)}
          >
            <option value="">All Departments / Languages</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.flagEmoji ? `${dept.flagEmoji} ` : ""}
                {dept.name} ({dept.code})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Class Selector */}
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-class`} className="text-xs font-semibold opacity-80">
          Target Class
        </label>
        <select
          id={`${formId}-class`}
          className="glass w-full rounded-xl px-3.5 py-2.5 text-sm bg-[var(--surface)] text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          value={selectedClassId}
          onChange={(e) => setSelectedClassId(e.target.value)}
          required
          disabled={classes.length === 0}
        >
          <option value="">
            {classRequired ? "Choose one of your assigned classes" : selectedDeptId ? "Choose a class in this department" : "Choose a class"}
          </option>
          {filteredClasses.map((schoolClass) => (
            <option key={schoolClass.id} value={schoolClass.id}>
              {schoolClass.name}
            </option>
          ))}
        </select>
        <p className="text-xs opacity-60">
          {classRequired
            ? classes.length ? "You can schedule sessions only for classes assigned to your account." : "Your account has no assigned class yet. Ask an administrator to assign one in Admin → Users."
            : "Each timetable belongs to one class and that class’s assigned teacher. Only enrolled students receive it."}
        </p>
      </div>

      {/* Session Title */}
      <div className="md:col-span-2 grid gap-1.5">
        <label htmlFor={`${formId}-title`} className="text-xs font-semibold opacity-80">
          Live Class Title
        </label>
        <GlassInput
          id={`${formId}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. French A1 Beginners Live Speaking Class"
          required
          maxLength={160}
        />
      </div>

      <div className="grid gap-1.5">
        <span className="text-xs font-semibold opacity-80">Assigned teacher</span>
        <p className="glass rounded-xl px-3.5 py-2.5 text-sm">{classes.find((item) => item.id === selectedClassId)?.teacherName || "Select a class to show its assigned teacher"}</p>
      </div>

      {/* Room / Location */}
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-room`} className="text-xs font-semibold opacity-80">
          Room / Platform Tag
        </label>
        <GlassInput
          id={`${formId}-room`}
          value={room}
          onChange={(e) => setRoom(e.target.value)}
          placeholder="Google Meet Online Class"
        />
      </div>

      {/* School day and two hour class slot */}
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-date`} className="text-xs font-semibold opacity-80">
          Class date
        </label>
        <GlassInput
          id={`${formId}-date`}
          type="date"
          required
          value={sessionDate}
          onChange={(e) => setSessionDate(e.target.value)}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-duration`} className="text-xs font-semibold opacity-80">Class duration</label>
        <select id={`${formId}-duration`} className="glass w-full rounded-xl px-3.5 py-2.5 text-sm" value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))}>
          {[60, 90, 120, 150, 180, 240].map((value) => <option key={value} value={value}>{value / 60} {value === 60 ? "hour" : "hours"}</option>)}
        </select>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-slot`} className="text-xs font-semibold opacity-80">
          Select a class start time
        </label>
        <GlassInput
          id={`${formId}-slot`}
          type="time"
          min="08:00"
          max="19:30"
          step={900}
          required
          value={sessionStartTime}
          onChange={(e) => setSessionStartTime(e.target.value)}
        />
        <p className="text-xs opacity-65">Choose any start from 8:00 a.m. to 7:30 p.m. in 15-minute steps. It ends at {endTimeLabel}. Times are East Africa Time; classes must finish by 8:00 p.m.</p>
      </div>

      {!classRequired && <label className="md:col-span-2 flex items-center gap-3 rounded-xl border border-white/15 p-3 text-sm font-semibold">
        <input type="checkbox" checked={publishToWebsite} onChange={(event) => setPublishToWebsite(event.target.checked)} />
        Publish this timetable on the public website and to students enrolled in its class
      </label>}

      {/* Google Meet Link */}
      <div className="md:col-span-2 rounded-2xl border border-white/15 bg-white/5 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 font-bold text-sm">
              🎥
            </span>
            <div>
              <h4 className="text-sm font-semibold text-white">Google Meet link</h4>
              <p className="text-xs opacity-70">
                Create the meeting in Google Meet, then paste its link here. Students and assigned staff will see it in their DLA portals.
              </p>
            </div>
          </div>
          <a className="text-xs font-semibold underline" href="https://meet.google.com/new">Create a Google Meet link</a>
        </div>

        <GlassInput
          type="url"
          value={meetUrl}
          onChange={(e) => setMeetUrl(e.target.value)}
          placeholder="https://meet.google.com/abc-defg-hij"
          required
        />

        <div className="flex flex-wrap items-center justify-between text-xs opacity-75">
          <span>Room links are shared with enrolled students and assigned staff in their portals.</span>
        </div>
      </div>

      {/* Recurring Checkbox */}
      <div className="md:col-span-2 flex items-center gap-2 text-sm">
        <input
          id={`${formId}-recurring`}
          type="checkbox"
          checked={recurring}
          onChange={(e) => setRecurring(e.target.checked)}
          className="h-4 w-4 rounded border-white/20 bg-transparent text-indigo-600 focus:ring-indigo-500"
        />
        <label htmlFor={`${formId}-recurring`} className="cursor-pointer">
          Repeat this session every week
        </label>
      </div>
      {recurring && (
        <div className="md:col-span-2 grid max-w-xs gap-1.5">
          <label htmlFor={`${formId}-recurrence-count`} className="text-xs font-semibold opacity-80">
            Number of weekly sessions (2 to 52)
          </label>
          <GlassInput
            id={`${formId}-recurrence-count`}
            type="number"
            min={2}
            max={52}
            required
            value={recurrenceCount}
            onChange={(event) => setRecurrenceCount(Number(event.target.value))}
          />
        </div>
      )}

      {/* Submit Buttons */}
      <div className="md:col-span-2 flex flex-wrap items-center gap-3 pt-2">
        <GlassButton
          type="submit"
          disabled={submitting || (classRequired && classes.length === 0)}
          className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold shadow-lg hover:shadow-indigo-500/25"
        >
          {submitting ? "Saving timetable…" : classRequired ? "Submit timetable for approval" : publishToWebsite ? "Publish timetable" : "Save timetable as hidden"}
        </GlassButton>
      </div>

      {/* Messages */}
      {error && (
        <p className="md:col-span-2 text-sm text-[var(--danger)] bg-red-500/10 border border-red-500/20 p-3 rounded-xl" role="alert">
          {error}
        </p>
      )}
      {success && (
        <div className="md:col-span-2 text-sm text-[var(--success)] bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl space-y-2" role="status">
          <p className="font-semibold">{success}</p>
          {createdMeetUrl && (
            <a
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 underline hover:text-emerald-200"
              href={createdMeetUrl}
            >
              🎥 Open the Google Meet link ↗
            </a>
          )}
        </div>
      )}
    </form>
  );
}
