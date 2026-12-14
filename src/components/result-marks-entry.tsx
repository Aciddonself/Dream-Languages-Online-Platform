"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { GlassButton, GlassInput } from "@/components/ui/glass";
import { SkillMarksFields } from "@/components/skill-marks-fields";

type Assessment = { id: string; title: string; assessmentType: string; classId: string | null; className: string | null; departmentCode?: string | null };
type Student = { id: string; name: string; registrationNumber: string | null; classId: string; className: string };

export function ResultMarksEntry({ assessments, students }: { assessments: Assessment[]; students: Student[] }) {
  const router = useRouter();
  const [assessmentId, setAssessmentId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [marksFormVersion, setMarksFormVersion] = useState(0);
  const assessment = assessments.find((item) => item.id === assessmentId);
  const eligibleStudents = useMemo(() => assessment?.classId ? students.filter((student) => student.classId === assessment.classId) : [], [assessment, students]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(""); setNotice("");
    const data = new FormData(form);
    const translationValue = data.get("translation");
    try {
      const response = await fetch("/api/academic/results", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        examId: assessmentId,
        studentId,
        listening: Number(data.get("listening")),
        speaking: Number(data.get("speaking")),
        writing: Number(data.get("writing")),
        reading: Number(data.get("reading")),
        translation: typeof translationValue === "string" && translationValue.trim() !== "" ? Number(translationValue) : undefined,
        comments: data.get("comments"),
      }) });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not save the marks.");
      setNotice("Marks saved as a draft for review. Stamp and publish the result when it is approved.");
      form.reset(); setStudentId(""); setMarksFormVersion((version) => version + 1); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the marks."); }
    finally { setBusy(false); }
  }

  return <section className="mb-6 rounded-2xl border border-[var(--border)] p-5">
    <h2 className="mb-1 text-lg font-semibold">Enter student skill marks</h2>
    <p className="mb-4 text-sm opacity-70">Record each language skill out of 25. The total out of 100 is calculated automatically and sent to the review queue.</p>
    <form className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
      <label className="grid gap-1 text-sm font-medium">Assessment
        <select className="glass w-full px-4 py-2.5" value={assessmentId} onChange={(event) => { setAssessmentId(event.target.value); setStudentId(""); }} required>
          <option value="">Select an assessment</option>{assessments.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.className ?? "Class missing"} · {item.assessmentType.replaceAll("_", " ")}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium">Enrolled student
        <select className="glass w-full px-4 py-2.5" value={studentId} onChange={(event) => setStudentId(event.target.value)} disabled={!assessmentId} required>
          <option value="">{assessmentId ? "Select a student" : "Select an assessment first"}</option>{eligibleStudents.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.registrationNumber ?? student.className}</option>)}
        </select>
      </label>
      <SkillMarksFields key={`${marksFormVersion}:${assessmentId}`} departmentCode={assessment?.departmentCode ?? "ENG"} />
      <GlassInput name="comments" placeholder="Teacher or reviewer comments (optional)" maxLength={2000} />
      <GlassButton type="submit" disabled={busy || !assessmentId || !studentId}>{busy ? "Saving marks…" : "Save marks for review"}</GlassButton>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="mt-3 text-sm text-emerald-700">{notice}</p>}
  </section>;
}
