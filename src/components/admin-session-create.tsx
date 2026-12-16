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
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sessionStartTime, setSessionStartTime] = useState("");
  const [repeatDays, setRepeatDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [examDate, setExamDate] = useState("");
  const [examTime, setExamTime] = useState("09:00");
  const [reportBackTime, setReportBackTime] = useState("09:00");
  const [deliveryMode, setDeliveryMode] = useState<"online" | "physical">("physical");
  const [room, setRoom] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reportBackDate = examDate ? new Date(new Date(`${examDate}T00:00:00Z`).getTime() + 7 * 86_400_000).toISOString().slice(0, 10) : "the exam date plus seven days";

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
      setTitle(`${dept.flagEmoji ?? ""} ${dept.name} Class`.trim());
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (classRequired && !selectedClassId) {
      setError(classes.length
        ? "Choose one of your assigned classes before scheduling."
        : "No class is assigned to your account yet. Ask an administrator to assign your teacher account to a class in Admin → Users.");
      return;
    }
    if (!startDate || !endDate || !sessionStartTime || !examDate || repeatDays.length === 0) {
      setError("Choose the level dates, teaching days, class time, and exam date and time.");
      return;
    }
    if (!classRequired && !window.confirm("Publish this timetable only to the selected class and its assigned teacher? It will not appear on the public website.")) return;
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
          startDate,
          endDate,
          startTime: sessionStartTime,
          repeatDays,
          examDate,
          examTime,
          reportBackTime,
          room,
          deliveryMode,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error?.formErrors?.[0] ?? data.error ?? "Could not save the class timetable.");
        return;
      }

      setSuccess(`${data.createdCount} timetable entries ${data.publicationStatus === "pending" ? "submitted for approval" : "published"}. ${data.holidayDatesSkipped ? `${data.holidayDatesSkipped} approved holiday date(s) were excluded. ` : ""}${data.message ?? ""}`);


      // Reset
      setTitle("");
      setSelectedClassId(classRequired && classes.length === 1 ? classes[0].id : "");
      setStartDate("");
      setEndDate("");
      setExamDate("");
      setSessionStartTime("");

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
          Class timetable title
        </label>
        <GlassInput
          id={`${formId}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. English A1 conversation practice"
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
          Classroom or location
        </label>
        <GlassInput
          id={`${formId}-room`}
          value={room}
          onChange={(e) => setRoom(e.target.value)}
          placeholder={deliveryMode === "physical" ? "Room, campus, or classroom" : "Optional online platform details"}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-mode`} className="text-xs font-semibold opacity-80">Class format</label>
        <select id={`${formId}-mode`} className="glass w-full rounded-xl px-3.5 py-2.5 text-sm" value={deliveryMode} onChange={(event) => setDeliveryMode(event.target.value as "online" | "physical")}>
          <option value="physical">Physical class</option>
          <option value="online">Online class</option>
        </select>
        <p className="text-xs opacity-65">Google Meet is attached separately after this timetable is scheduled.</p>
      </div>

      {/* Level date range and repeating class slot */}
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-date`} className="text-xs font-semibold opacity-80">
          Level starts on
        </label>
        <GlassInput
          id={`${formId}-date`}
          type="date"
          required
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-end-date`} className="text-xs font-semibold opacity-80">Level ends on</label>
        <GlassInput id={`${formId}-end-date`} type="date" required min={startDate || undefined} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${formId}-slot`} className="text-xs font-semibold opacity-80">
          Daily class start time
        </label>
        <GlassInput
          id={`${formId}-slot`}
          type="time"
          min="08:00"
          max="18:00"
          step={900}
          required
          value={sessionStartTime}
          onChange={(e) => setSessionStartTime(e.target.value)}
        />
        <p className="text-xs opacity-65">Every class session lasts exactly two hours. Choose 8:00 a.m. to 6:00 p.m. EAT so class ends by 8:00 p.m.</p>
      </div>
      <fieldset className="grid gap-2 md:col-span-2">
        <legend className="text-xs font-semibold opacity-80">Teaching days — default is daily, Monday to Friday</legend>
        <div className="flex flex-wrap gap-2">{[[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"]].map(([day, label]) => <label key={day} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm"><input type="checkbox" checked={repeatDays.includes(Number(day))} onChange={(event) => setRepeatDays((current) => event.target.checked ? [...current, Number(day)].sort() : current.filter((value) => value !== Number(day)))} />{label}</label>)}</div>
        <p className="text-xs opacity-65">Select fewer days for a non-daily class. Approved school holidays are automatically excluded.</p>
      </fieldset>
      <div className="grid gap-1.5"><label htmlFor={`${formId}-exam-date`} className="text-xs font-semibold opacity-80">Level exam date (within the level period)</label><GlassInput id={`${formId}-exam-date`} type="date" min={startDate || undefined} max={endDate || undefined} required value={examDate} onChange={(e) => setExamDate(e.target.value)} /></div>
      <div className="grid gap-1.5"><label htmlFor={`${formId}-exam-time`} className="text-xs font-semibold opacity-80">Exam start time</label><GlassInput id={`${formId}-exam-time`} type="time" min="08:00" max="18:00" required value={examTime} onChange={(e) => setExamTime(e.target.value)} /></div>
      <div className="grid gap-1.5"><label htmlFor={`${formId}-report-time`} className="text-xs font-semibold opacity-80">Next-level report-back time</label><GlassInput id={`${formId}-report-time`} type="time" min="08:00" max="18:00" required value={reportBackTime} onChange={(e) => setReportBackTime(e.target.value)} /><p className="text-xs opacity-65">Report-back date is {reportBackDate} (one week after the exam).</p></div>
      {!classRequired && <p className="md:col-span-2 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 text-sm">This term timetable is for the selected class and assigned teacher. Teacher proposals require admin or Head of Academics approval. The public website timetable remains managed separately in Website CMS.</p>}

      {/* Submit Buttons */}
      <div className="md:col-span-2 flex flex-wrap items-center gap-3 pt-2">
        <GlassButton
          type="submit"
          disabled={submitting || (classRequired && classes.length === 0)}
          className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold shadow-lg hover:shadow-indigo-500/25"
        >
          {submitting ? "Saving timetable…" : classRequired ? "Submit timetable for approval" : "Publish to assigned class"}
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
        </div>
      )}
    </form>
  );
}
