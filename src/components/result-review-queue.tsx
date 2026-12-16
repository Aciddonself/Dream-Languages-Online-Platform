"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StudentDocumentStampControl } from "@/components/student-document-stamp-control";
import { getLanguageAssessment } from "@/lib/language-assessments";

export type PendingResult = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: string | null;
  examTitle: string;
  assessmentType: string;
  className: string;
  score: number | null;
  listening: number | null;
  speaking: number | null;
  writing: number | null;
  reading: number | null;
  translation: number | null;
  grammar: number | null;
  departmentCode: string | null;
  grade: string | null;
  comments: string | null;
  createdAt: string;
  documentStampedAt: string | null;
  documentStamperName: string | null;
  documentStamperTitle: string | null;
};

export function ResultReviewQueue({ results }: { results: PendingResult[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function publish(resultId: string) {
    setBusyId(resultId);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/academic/results/${resultId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not publish the reviewed result.");
      setMessage("Result published to the student portal.");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not publish the result.");
    } finally {
      setBusyId("");
    }
  }

  if (!results.length) return <p className="rounded-xl border border-white/10 p-4 text-sm opacity-70">No results are waiting for review.</p>;

  return <div className="space-y-4">
    {results.map((result) => {
      const stamped = Boolean(result.documentStampedAt && result.documentStamperName && result.documentStamperTitle);
      const rubric = getLanguageAssessment(result.departmentCode);
      return <article key={result.id} className="grid gap-4 rounded-2xl border border-white/15 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,auto)]">
        <div>
          <h2 className="font-semibold">{result.studentName} · {result.examTitle}</h2>
          <p className="text-sm opacity-70">{result.registrationNumber ?? "Registration number pending"} · {result.className} · {result.assessmentType.replaceAll("_", " ")}</p>
          <p className="mt-2">{[...rubric.modules, ...(result.translation === null ? [] : rubric.advancedModule ? [rubric.advancedModule] : [])].map((module) => `${module.label} ${result[module.key] ?? (module.key === "reading" ? result.grammar : null) ?? "—"}/25`).join(" · ")}</p>
          <p className="mt-1">{result.departmentCode === "GER" ? "Summe" : "Total"}: <strong>{result.score ?? "Not scored"}/100</strong>{result.grade ? ` · ${result.departmentCode === "GER" ? "Note" : "Grade"} ${result.grade}` : ""} · {result.departmentCode === "GER" ? "Bestanden ab" : "Pass mark"} {rubric.passMark}%</p>
          {result.comments && <p className="mt-1 text-sm opacity-75">{result.comments}</p>}
          <p className="mt-1 text-xs opacity-60">Submitted {new Date(result.createdAt).toLocaleString()}</p>
          <p className={`mt-2 text-sm font-semibold ${stamped ? "text-emerald-700" : "text-amber-700"}`}>{stamped ? "Student record stamped and ready to publish" : "Stamp the student record before publishing"}</p>
        </div>
        <div className="grid content-start gap-3">
          <StudentDocumentStampControl
            studentId={result.studentId}
            stampedAt={result.documentStampedAt ? new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" }).format(new Date(result.documentStampedAt)) : null}
            stamperName={result.documentStamperName}
            stamperTitle={result.documentStamperTitle}
          />
          <button type="button" disabled={!stamped || busyId === result.id} onClick={() => void publish(result.id)} className="glass rounded-xl px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50">
            {busyId === result.id ? "Publishing…" : "Publish to student portal"}
          </button>
        </div>
      </article>;
    })}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
  </div>;
}
