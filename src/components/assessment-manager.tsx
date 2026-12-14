"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { GlassButton, GlassInput } from "@/components/ui/glass";
import { ExamQuestionEditor } from "@/components/exam-question-editor";
import { SkillMarksFields } from "@/components/skill-marks-fields";

type ClassOption = { id: string; name: string; departmentCode?: string | null };
type ExamOption = { id: string; title: string; assessmentType: string; classId: string | null; departmentCode?: string | null };
type StudentOption = { id: string; name: string; classId: string; className: string };

async function readApiResponse(response: Response): Promise<{ error?: unknown; [key: string]: unknown }> {
  const text = await response.text();
  try { return JSON.parse(text) as { error?: unknown; [key: string]: unknown }; }
  catch {
    throw new Error(`The results service returned an unreadable response (HTTP ${response.status}). Refresh and try again. If it continues, check the Railway deployment logs.`);
  }
}

function apiError(payload: { error?: unknown }, fallback: string) {
  if (typeof payload.error === "string") return payload.error;
  if (payload.error) return JSON.stringify(payload.error);
  return fallback;
}

export function AssessmentManager({
  classes,
  exams,
  students,
  canReviewPromotion,
}: {
  classes: ClassOption[];
  exams: ExamOption[];
  students: StudentOption[];
  canReviewPromotion: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [submissionMarksVersion, setSubmissionMarksVersion] = useState(0);
  const [correctionMarksVersion, setCorrectionMarksVersion] = useState(0);
  const [submissionExamId, setSubmissionExamId] = useState("");
  const [correctionExamId, setCorrectionExamId] = useState("");
  const submissionExam = exams.find((exam) => exam.id === submissionExamId);
  const correctionExam = exams.find((exam) => exam.id === correctionExamId);

  async function createAssessment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setMessage("");
    setBusy(true);
    const data = new FormData(form);
    try {
      const response = await fetch("/api/academic/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.get("title"),
          description: data.get("description"),
          classId: data.get("classId"),
          assessmentType: data.get("assessmentType"),
          startsAt: data.get("startsAt") ? new Date(String(data.get("startsAt"))).toISOString() : undefined,
          endsAt: data.get("endsAt") ? new Date(String(data.get("endsAt"))).toISOString() : undefined,
          durationMinutes: Number(data.get("durationMinutes")),
        }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) {
        setError(apiError(result, "Could not create assessment."));
        return;
      }
      setMessage("Assessment published for the selected class.");
      form.reset();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create the assessment.");
    } finally {
      setBusy(false);
    }
  }

  async function submitResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setMessage("");
    setBusy(true);
    const data = new FormData(form);
    const translationValue = data.get("translation");
    try {
      const response = await fetch("/api/academic/results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: data.get("examId"),
          studentId: data.get("studentId"),
          listening: Number(data.get("listening")),
          speaking: Number(data.get("speaking")),
          writing: Number(data.get("writing")),
          reading: Number(data.get("reading")),
          translation: typeof translationValue === "string" && translationValue.trim() !== "" ? Number(translationValue) : undefined,
          comments: data.get("comments"),
        }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) {
        setError(apiError(result, "Could not submit result for review."));
        return;
      }
      setMessage("Result submitted to the admin and HOD review queue. It will appear in the student portal after approval and publishing.");
      form.reset();
      setSubmissionMarksVersion((version) => version + 1);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to submit the result for review.");
    } finally {
      setBusy(false);
    }
  }

  async function correctResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setMessage("");
    setBusy(true);
    const data = new FormData(form);
    const translationValue = data.get("correctionTranslation");
    try {
      const response = await fetch("/api/academic/results", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examId: data.get("correctionExamId"),
          studentId: data.get("correctionStudentId"),
          listening: Number(data.get("correctionListening")),
          speaking: Number(data.get("correctionSpeaking")),
          writing: Number(data.get("correctionWriting")),
          reading: Number(data.get("correctionReading")),
          translation: typeof translationValue === "string" && translationValue.trim() !== "" ? Number(translationValue) : undefined,
          comments: data.get("correctionComments"),
          reason: data.get("correctionReason"),
        }),
      });
      const result = await readApiResponse(response);
      if (!response.ok) {
        setError(apiError(result, "Could not correct published marks."));
        return;
      }
      setMessage(typeof result.message === "string" ? result.message : "Correction saved for review. Publish the corrected result to release the updated report card.");
      form.reset();
      setCorrectionMarksVersion((version) => version + 1);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to correct the published mark.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form className="grid gap-3 md:grid-cols-2" onSubmit={createAssessment}>
        <GlassInput name="title" placeholder="Assessment title" maxLength={160} required />
        <select className="glass w-full px-4 py-2.5" name="classId" defaultValue="" required>
          <option value="">Select class</option>
          {classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
        </select>
        <select className="glass w-full px-4 py-2.5" name="assessmentType" defaultValue="test">
          <option value="test">Test</option><option value="exam">Examination</option><option value="final_exam">Final examination</option>
        </select>
        <GlassInput name="durationMinutes" type="number" min={5} max={480} defaultValue={60} required />
        <GlassInput name="startsAt" type="datetime-local" aria-label="Assessment start time" />
        <GlassInput name="endsAt" type="datetime-local" aria-label="Assessment end time" />
        <GlassInput name="description" placeholder="Instructions or description (optional)" maxLength={2000} />
        <GlassButton type="submit" disabled={busy || !classes.length}>{busy ? "Saving..." : "Create and publish assessment"}</GlassButton>
      </form>

      <ExamQuestionEditor exams={exams} />

      <div className="border-t border-white/10 pt-5">
        <h3 className="font-semibold mb-3">Submit assessment result for review</h3>
        <form className="grid gap-3 md:grid-cols-2" onSubmit={submitResult}>
          <select className="glass w-full px-4 py-2.5" name="examId" value={submissionExamId} onChange={(event) => setSubmissionExamId(event.target.value)} required>
            <option value="">Select assessment</option>
            {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title} ({exam.assessmentType.replaceAll("_", " ")})</option>)}
          </select>
          <select className="glass w-full px-4 py-2.5" name="studentId" defaultValue="" required>
            <option value="">Select enrolled student</option>
            {students.map((student) => <option key={`${student.classId}:${student.id}`} value={student.id}>{student.className} · {student.name}</option>)}
          </select>
          <SkillMarksFields key={`${submissionMarksVersion}:${submissionExamId}`} departmentCode={submissionExam?.departmentCode ?? "ENG"} />
          <GlassInput name="comments" placeholder="Teacher comments (optional)" maxLength={2000} />
          <GlassButton type="submit" disabled={busy || !exams.length || !students.length}>{busy ? "Submitting..." : "Submit for admin/HOD review"}</GlassButton>
        </form>
      </div>

      {canReviewPromotion && (
        <div id="correct-published-mark" className="scroll-mt-6 border-t border-white/10 pt-5">
          <h3 className="font-semibold mb-3">Correct a published mark</h3>
          <p className="mb-3 text-sm opacity-70">Admin and HOD corrections are recorded in the audit log. Saving a correction temporarily removes the old result from the student portal and returns it to the review queue. Stamp and publish it again to release the corrected report card. Existing class promotions are not automatically repeated.</p>
          <form className="grid gap-3 md:grid-cols-2" onSubmit={correctResult}>
            <select className="glass w-full px-4 py-2.5" name="correctionExamId" value={correctionExamId} onChange={(event) => setCorrectionExamId(event.target.value)} required>
              <option value="">Select assessment</option>
              {exams.map((exam) => <option key={`correction-${exam.id}`} value={exam.id}>{exam.title} ({exam.assessmentType.replaceAll("_", " ")})</option>)}
            </select>
            <select className="glass w-full px-4 py-2.5" name="correctionStudentId" defaultValue="" required>
              <option value="">Select student</option>
              {students.map((student) => <option key={`correction-${student.classId}:${student.id}`} value={student.id}>{student.className} · {student.name}</option>)}
            </select>
            <SkillMarksFields key={`${correctionMarksVersion}:${correctionExamId}`} namePrefix="correction" departmentCode={correctionExam?.departmentCode ?? "ENG"} />
            <GlassInput name="correctionComments" placeholder="Corrected comments (optional)" maxLength={2000} />
            <GlassInput name="correctionReason" placeholder="Reason for correction (required)" minLength={3} maxLength={1000} required />
            <GlassButton type="submit" disabled={busy || !exams.length || !students.length}>{busy ? "Saving..." : "Save mark correction"}</GlassButton>
          </form>
        </div>
      )}

      {error && <p className="text-sm text-[var(--danger)]" role="alert">{error}</p>}
      {message && <p className="text-sm text-[var(--success)]" role="status">{message}</p>}
    </div>
  );
}
