"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GlassCard } from "@/components/ui/glass";

type Level = { id: string; code: string; name: string; departmentId: string; departmentName: string };
type Schedule = { id: string; amount: number; paid: number; currency: string; dueDate: string; status: string; levelId: string | null; levelCode: string | null; termId?: string | null };
type Receipt = { paymentId: string; amount: number; currency: string; method: string; paidAt: string };
type Student = { id: string; name: string; email: string; registrationNumber: string | null; departmentId: string | null; departmentName: string | null; studyMode: string | null; currentLevelId: string | null; currentLevelCode: string | null; schedules: Schedule[]; receipts: Receipt[] };

export function FinanceStudentFeesManager({ students, levels }: { students: Student[]; levels: Level[] }) {
  const studentsWithBalance = useMemo(() => students.filter((student) => student.schedules.some((schedule) => schedule.amount > schedule.paid)), [students]);
  const studentsWithoutBalance = useMemo(() => students.filter((student) => student.schedules.length > 0 && !student.schedules.some((schedule) => schedule.amount > schedule.paid)), [students]);
  const studentsNeedingSetup = useMemo(() => students.filter((student) =>
    student.schedules.length === 0 || Boolean(student.currentLevelId && !student.schedules.some((schedule) => schedule.levelId === student.currentLevelId)),
  ), [students]);
  const [group, setGroup] = useState<"balance" | "clear" | "setup">(() =>
    studentsNeedingSetup.length ? "setup" : studentsWithBalance.length ? "balance" : "clear",
  );
  const visibleStudents = group === "balance" ? studentsWithBalance : group === "setup" ? studentsNeedingSetup : studentsWithoutBalance;
  if (!students.length) return <GlassCard className="p-5 text-sm opacity-70">No active or registered students match this search.</GlassCard>;
  return <div className="grid gap-4">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter students by fee balance">
      <button type="button" role="tab" aria-selected={group === "setup"} onClick={() => setGroup("setup")} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${group === "setup" ? "border-[var(--accent)] bg-[var(--accent)]/15" : "border-[var(--border)]"}`}>
        Fee setup needed <span className="ml-1 rounded-full bg-black/10 px-2 py-0.5">{studentsNeedingSetup.length}</span>
      </button>
      <button type="button" role="tab" aria-selected={group === "balance"} onClick={() => setGroup("balance")} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${group === "balance" ? "border-[var(--accent)] bg-[var(--accent)]/15" : "border-[var(--border)]"}`}>
        Balance due <span className="ml-1 rounded-full bg-black/10 px-2 py-0.5">{studentsWithBalance.length}</span>
      </button>
      <button type="button" role="tab" aria-selected={group === "clear"} onClick={() => setGroup("clear")} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${group === "clear" ? "border-[var(--accent)] bg-[var(--accent)]/15" : "border-[var(--border)]"}`}>
        No balance due <span className="ml-1 rounded-full bg-black/10 px-2 py-0.5">{studentsWithoutBalance.length}</span>
      </button>
    </div>
    {!visibleStudents.length ? <GlassCard className="p-5 text-sm opacity-70">{group === "balance" ? "No students currently have a balance due." : group === "setup" ? "Every student in this view has a fee schedule for their current level." : "No students with settled fee schedules match this search."}</GlassCard> : <div className="grid gap-4">{visibleStudents.map((student) => {
    const options = levels.filter((level) => level.departmentId === student.departmentId);
    return <GlassCard key={student.id} id={`student-${student.id}`} className="scroll-mt-24 space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div className="min-w-0"><h2 className="font-bold">{student.name}</h2>
          <p className="text-sm opacity-70">{student.registrationNumber ?? "Registration number pending"} · {student.departmentName ?? "Department unassigned"}</p>
          <p className="text-xs opacity-60">{student.email}</p></div>
        <div className="flex flex-wrap gap-2"><span className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold">{student.studyMode === "online" ? "Online student" : student.studyMode === "physical" ? "Physical student" : "Study mode not specified"}</span><span className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold">{student.currentLevelCode ? "Assigned level " + student.currentLevelCode : "Level not assigned"}</span></div>
      </div>
      {student.schedules.length > 1 && (() => {
        const counts = new Map<string, number>();
        for (const item of student.schedules) {
          const key = `${item.levelId ?? "unknown"}:${item.termId ?? "no-term"}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const duplicateGroups = [...counts.values()].filter((count) => count > 1).length;
        return duplicateGroups ? <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">This student has {duplicateGroups} level and term combination(s) with multiple fee schedules. Review each existing schedule below and correct the right one before assigning more fees. Payments already recorded remain attached to their schedule.</p> : null;
      })()}
      {student.currentLevelId && !student.schedules.some((schedule) => schedule.levelId === student.currentLevelId) && <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">This student is assigned to {student.currentLevelCode ?? "a new level"}, but has no fee schedule for that level yet. Assign the new level’s full fees below; payments from previous levels remain on their original schedules.</p>}
      {student.schedules.length ? student.schedules.map((schedule) => <FeeScheduleEditor
        key={schedule.id + ":" + schedule.amount + ":" + schedule.paid + ":" + schedule.currency + ":" + schedule.dueDate + ":" + schedule.levelId}
        student={student} students={students} levels={levels} schedule={schedule}
      />) : <p className="rounded-xl border border-dashed border-[var(--border)] p-3 text-sm opacity-70">No fee schedule yet. Add this student’s fees by language level before recording a payment.</p>}
      {student.departmentId ? <FeeScheduleEditor key={student.id + ":new"} student={student} students={students} levels={levels} /> : <p className="text-sm text-amber-800">Assign a language department before setting fees by level.</p>}
      {student.departmentId && !options.length && <p className="text-sm text-amber-800">No active classes with language levels are available in this department.</p>}
      <section className="border-t border-[var(--border)] pt-3" aria-label={`Receipts for ${student.name}`}>
        <h3 className="font-semibold">Verified payments and receipts</h3>
        {student.receipts.length ? <ul className="mt-2 grid gap-2">{student.receipts.map((receipt) => <li key={receipt.paymentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3 text-sm">
          <span>{receipt.currency} {receipt.amount.toLocaleString()} · {receipt.method.replaceAll("_", " ")} · {receipt.paidAt}</span>
          <a className="font-semibold underline" href={`/api/portal/documents/receipt/${receipt.paymentId}`} target="_blank" rel="noreferrer">Download / print receipt</a>
        </li>)}</ul> : <p className="mt-1 text-sm opacity-65">No verified payments or receipts yet.</p>}
      </section>
    </GlassCard>;
  })}</div>}
  </div>;
}

function FeeScheduleEditor({ student, students, levels, schedule }: { student: Student; students: Student[]; levels: Level[]; schedule?: Schedule }) {
  const router = useRouter();
  const [studentId, setStudentId] = useState(student.id);
  const [levelId, setLevelId] = useState(schedule?.levelId ?? student.currentLevelId ?? "");
  const [amount, setAmount] = useState(schedule ? String(schedule.amount) : "");
  const [currency, setCurrency] = useState(schedule?.currency ?? "UGX");
  const [dueDate, setDueDate] = useState(schedule?.dueDate ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [existingScheduleId, setExistingScheduleId] = useState("");
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const selectedStudent = students.find((item) => item.id === studentId) ?? student;
  const availableLevels = levels.filter((level) => level.departmentId === selectedStudent.departmentId);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setExistingScheduleId("");
    const isNewAssignment = !schedule;
    const isStudentCorrection = Boolean(schedule && studentId !== student.id);
    if (isNewAssignment || isStudentCorrection) {
      const identity = [selectedStudent.registrationNumber, selectedStudent.departmentName].filter(Boolean).join(" · ");
      const selectedLevel = availableLevels.find((level) => level.id === levelId);
      const prompt = isStudentCorrection
        ? `You are moving this fee schedule to ${selectedStudent.name}${identity ? ` (${identity})` : ""}. Confirm this is the correct student before saving the correction.`
        : `Before assigning ${currency} ${Number(amount || 0).toLocaleString()}${selectedLevel ? ` for ${selectedLevel.code}` : ""}, check that this is the right student: ${selectedStudent.name}${identity ? ` (${identity})` : ""}. Continue?`;
      if (!window.confirm(prompt)) return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/finance/student-fees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        studentId, scheduleId: schedule?.id, levelId, amount: Number(amount), currency, dueDate: dueDate || null,
      }) });
      const data = await response.json().catch(() => ({})) as { error?: string; existingScheduleId?: string };
      if (!response.ok) {
        setExistingScheduleId(data.existingScheduleId ?? "");
        throw new Error(data.error ?? "Could not save this fee schedule.");
      }
      setNotice(isNewAssignment ? "Fees assigned and signed in the audit record under your account." : "Fee details saved and recorded in the audit history."); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this fee schedule."); }
    finally { setBusy(false); }
  }
  async function deleteSchedule() {
    if (!schedule) return;
    setDeleteConfirmOpen(false);
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/finance/student-fees", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleId: schedule.id }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not delete this fee schedule.");
      setNotice("Fee schedule deleted.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete this fee schedule.");
    } finally { setBusy(false); }
  }
  return <form id={schedule ? `fee-schedule-${schedule.id}` : undefined} onSubmit={save} className="grid gap-3 rounded-xl border border-[var(--border)] bg-white/25 p-3 sm:grid-cols-2 lg:grid-cols-5">
    {schedule && <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-5">
      <p className="font-semibold">Edit assigned fees for this student</p>
      <button type="button" onClick={() => setDeleteConfirmOpen(true)} disabled={busy || schedule.paid > 0} title={schedule.paid > 0 ? "Schedules with payments cannot be deleted. Edit the amount to correct it." : "Delete this unpaid fee schedule"} className="btn-glass rounded-lg border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-800 disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? "Working…" : "Delete wrongly assigned fees"}
      </button>
    </div>}
    {schedule && <label className="grid gap-1 text-sm font-semibold sm:col-span-2 lg:col-span-1">Assigned student
      <select className="glass rounded-lg px-3 py-2" value={studentId} disabled={schedule.paid > 0} onChange={(event) => {
        const nextId = event.target.value;
        const nextStudent = students.find((item) => item.id === nextId);
        setStudentId(nextId);
        if (nextStudent?.departmentId !== selectedStudent.departmentId) setLevelId(nextStudent?.currentLevelId ?? "");
      }} required>
        {students.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.registrationNumber ?? "No registration number"} · {item.departmentName ?? "No department"}</option>)}
      </select>
      <span className="text-xs font-normal opacity-70">To move a schedule to another student, clear the page filters first so the correct student is listed.</span>
    </label>}
    <label className="grid gap-1 text-sm font-semibold sm:col-span-2 lg:col-span-1">Language level
      <select className="glass rounded-lg px-3 py-2" value={levelId} disabled={Boolean(schedule && schedule.paid > 0)} onChange={(event) => setLevelId(event.target.value)} required>
        <option value="">Choose level</option>{availableLevels.map((level) => <option key={level.id} value={level.id}>{level.departmentName} · {level.code} · {level.name}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-sm font-semibold">Total fees due
      <input className="glass rounded-lg px-3 py-2" type="number" min={schedule?.paid || 1} max="100000000" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} required />
    </label>
    <label className="grid gap-1 text-sm font-semibold">Currency
      <select className="glass rounded-lg px-3 py-2" value={currency} onChange={(event) => setCurrency(event.target.value)} required><option value="UGX">UGX</option><option value="USD">USD</option></select>
    </label>
    <label className="grid gap-1 text-sm font-semibold">Due date
      <input className="glass rounded-lg px-3 py-2" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
    </label>
    <div className="flex items-end"><button type="submit" disabled={busy || !availableLevels.length} className="btn-glass btn-glass-primary w-full rounded-lg px-3 py-2 font-semibold">{busy ? "Saving…" : schedule ? "Save fee edits" : "Assign and sign fees"}</button></div>
    {schedule && <p className="text-xs opacity-70 sm:col-span-2 lg:col-span-5">{schedule.currency} {schedule.paid.toLocaleString()} paid · {schedule.currency} {Math.max(schedule.amount - schedule.paid, 0).toLocaleString()} outstanding · {schedule.levelCode ?? "Selected level"}{schedule.paid > 0 ? " · This paid schedule stays with its original level; assign a separate schedule for another level." : ""}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700 sm:col-span-2 lg:col-span-5">{notice}</p>}
    {error && <div role="alert" className="grid gap-2 text-sm text-red-700 sm:col-span-2 lg:col-span-5">
      <p>{error}</p>
      {error.includes("already has a fee schedule for this level and term") && <Link
        className="btn-glass w-fit rounded-lg px-3 py-2 font-semibold text-[var(--foreground)]"
        href={existingScheduleId
          ? `/finance/students?q=${encodeURIComponent(student.registrationNumber || student.name)}#fee-schedule-${existingScheduleId}`
          : `/finance/students?q=${encodeURIComponent(student.registrationNumber || student.name)}#student-${student.id}`}
      >Open the existing fee schedule for {student.name}</Link>}
    </div>}
    {deleteConfirmOpen && schedule && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteConfirmOpen(false); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby={`delete-fee-title-${schedule.id}`} aria-describedby={`delete-fee-description-${schedule.id}`} className="glass-strong w-full max-w-lg rounded-2xl border border-[var(--border)] p-6 shadow-2xl">
        <div className="flex items-start gap-4">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-xl font-bold text-red-700">!</span>
          <div className="min-w-0">
            <h2 id={`delete-fee-title-${schedule.id}`} className="display-font text-xl font-bold">Delete this fee schedule?</h2>
            <p id={`delete-fee-description-${schedule.id}`} className="mt-2 text-sm leading-6 opacity-80">
              This will remove the {schedule.currency} {schedule.amount.toLocaleString()} fee schedule for <strong>{student.name}</strong> ({schedule.levelCode ?? "selected level"}). This action is recorded in the audit log and cannot be undone. No payments are recorded on this schedule.
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" autoFocus onClick={() => setDeleteConfirmOpen(false)} className="btn-glass rounded-lg px-4 py-2 font-semibold">Keep schedule</button>
          <button type="button" onClick={() => void deleteSchedule()} disabled={busy} className="btn-glass rounded-lg border border-red-600/40 bg-red-700 px-4 py-2 font-semibold text-white shadow-md disabled:opacity-60">
            {busy ? "Deleting…" : "Delete fee schedule"}
          </button>
        </div>
      </section>
    </div>}
  </form>;
}
