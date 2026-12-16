"use client";

import { useState } from "react";
import { GlassButton, GlassCard } from "@/components/ui/glass";
import { getLanguageAssessment } from "@/lib/language-assessments";

type StudentOption = { id: string; name: string; registrationNumber: string; classId: string; className: string };
type ReportCard = {
  student: { id: string; name: string; registrationNumber: string };
  class: { id: string; name: string; departmentName: string | null; departmentCode: string | null; levelName: string | null };
  reportingPeriod: string;
  assessments: { title: string; type: string; score: number | null; listening: number | null; speaking: number | null; writing: number | null; reading: number | null; translation: number | null; grammar: number | null; grade: string | null; comments: string | null }[];
  summary: { completedAssessments: number; scoredAssessments: number; average: number | null; grade: string | null; attendance: { total: number; attended: number; missed: number; rate: number }; completedClasses: number; finalExamScore: number | null };
  computedAt: string;
  note: string;
};

async function readResponse(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new Error("The server returned an unexpected response. Refresh the page and try again.");
  }
  return response.json() as Promise<Record<string, unknown>>;
}

export function TeacherReportCardComputer({ students }: { students: StudentOption[] }) {
  const [studentId, setStudentId] = useState("");
  const [classId, setClassId] = useState("");
  const [report, setReport] = useState<ReportCard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const availableStudents = students.filter((student) => !classId || student.classId === classId);
  const classOptions = [...new Map(students.map((student) => [student.classId, student.className])).entries()];

  async function compute() {
    setError("");
    setReport(null);
    if (!studentId || !classId) {
      setError("Select both a class and student.");
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({ studentId, classId });
      const response = await fetch(`/api/academic/report-cards?${query}`, { cache: "no-store" });
      const result = await readResponse(response);
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not compute this report card.");
      setReport(result as unknown as ReportCard);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not compute this report card. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <GlassCard className="grid gap-3 p-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block text-sm font-semibold">Class
          <select className="glass mt-1 w-full px-4 py-3" value={classId} onChange={(event) => {
            setClassId(event.target.value);
            setStudentId("");
            setReport(null);
            setError("");
          }}>
            <option value="">Select your class</option>
            {classOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">Student
          <select className="glass mt-1 w-full px-4 py-3" value={studentId} onChange={(event) => {
            setStudentId(event.target.value);
            setReport(null);
            setError("");
          }} disabled={!classId}>
            <option value="">{classId ? "Select a student" : "Select a class first"}</option>
            {availableStudents.map((student) => <option key={`${student.classId}:${student.id}`} value={student.id}>
              {student.name} · {student.registrationNumber}
            </option>)}
          </select>
        </label>
        <GlassButton type="button" variant="primary" onClick={compute} disabled={loading || !studentId || !classId}>
          {loading ? "Computing…" : "Compute report card"}
        </GlassButton>
      </GlassCard>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700">{error}</p>}

      {report && (
        <GlassCard className="space-y-5 p-5" aria-live="polite">
          {(() => { const rubric = getLanguageAssessment(report.class.departmentCode); return <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide opacity-60">Draft report card calculation</p>
              <h2 className="mt-1 text-2xl font-bold">{report.student.name}</h2>
              <p className="text-sm opacity-70">{report.student.registrationNumber} · {report.class.departmentName ?? "Language pending"} · {report.class.levelName ?? report.class.name}</p>
              <p className="mt-1 text-sm opacity-70">Reporting period: {report.reportingPeriod}</p>
            </div>
            <p className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold">Pending official review and stamp</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Summary label="Assessment average" value={report.summary.average === null ? "Pending" : `${report.summary.average}%`} />
            <Summary label={report.class.departmentCode === "GER" ? "Deutsche Note" : "Overall grade"} value={report.summary.grade ?? "Pending"} />
            <Summary label="Attendance" value={`${report.summary.attendance.rate}%`} detail={`${report.summary.attendance.attended} attended · ${report.summary.attendance.missed} missed · ${report.summary.attendance.total} classes`} />
            <Summary label="Final exam" value={report.summary.finalExamScore === null ? "Not recorded" : `${report.summary.finalExamScore}%`} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead><tr className="bg-[var(--surface-strong)]"><th className="p-3">Assessment</th><th className="p-3">Type</th>{rubric.modules.map((module) => <th className="p-3" key={module.key}>{module.label}</th>)}{rubric.advancedModule && <th className="p-3">{rubric.advancedModule.label}</th>}<th className="p-3">{report.class.departmentCode === "GER" ? "Summe / 100" : "Total /100"}</th><th className="p-3">{report.class.departmentCode === "GER" ? "Note" : "Grade"}</th></tr></thead>
              <tbody>{report.assessments.length ? report.assessments.map((item, index) => (
                <tr key={`${item.title}:${index}`} className="border-t border-[var(--border)]">
                  <td className="p-3">{item.title}</td><td className="p-3 capitalize">{item.type}</td>
                  {rubric.modules.map((module) => <td className="p-3" key={module.key}>{item[module.key] ?? (module.key === "reading" ? item.grammar : null) ?? "—"}</td>)}{rubric.advancedModule && <td className="p-3">{item.translation ?? "—"}</td>}
                  <td className="p-3 font-bold">{item.score === null ? "Pending" : item.score}</td><td className="p-3">{item.grade ?? (report.class.departmentCode === "GER" && item.score !== null ? rubric.gradeBands.find((band) => item.score! >= band.min)?.label : null) ?? "—"}</td>
                </tr>
              )) : <tr><td colSpan={rubric.modules.length + (rubric.advancedModule ? 5 : 4)} className="p-5 text-center opacity-70">No published assessment marks are available for this student in this class yet.</td></tr>}</tbody>
            </table>
          </div>
          <p className="text-xs opacity-65">{rubric.framework} {report.note} Computed {new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" }).format(new Date(report.computedAt))}.</p>
          </>; })()}
        </GlassCard>
      )}
    </div>
  );
}

function Summary({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-strong)] p-4"><p className="text-xs opacity-65">{label}</p><p className="mt-1 text-xl font-bold">{value}</p>{detail && <p className="mt-1 text-xs opacity-70">{detail}</p>}</div>;
}
