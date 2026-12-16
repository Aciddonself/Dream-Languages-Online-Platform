"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type ClassOption = { id: string; name: string; departmentId: string | null; departmentName: string | null; teacherId: string | null };
type DepartmentOption = { id: string; name: string };
export function AdminUserClassAssignment({
  userId,
  role,
  assignedClassId,
  assignedClassIds = [],
  departmentId,
  departments,
  classes,
}: {
  userId: string;
  role: "student" | "teacher";
  assignedClassId: string;
  assignedClassIds?: string[];
  departmentId: string | null;
  departments: DepartmentOption[];
  classes: ClassOption[];
}) {
  const router = useRouter();
  const [selectedDepartment, setSelectedDepartment] = useState(departmentId ?? "");
  const [selectedClass, setSelectedClass] = useState(assignedClassId);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(assignedClassIds);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const assignedClassIdsKey = assignedClassIds.join(",");
  const options = classes.filter((schoolClass) => schoolClass.departmentId === selectedDepartment);
  const teacherOptions = options.filter((schoolClass) => !schoolClass.teacherId || schoolClass.teacherId === userId);
  const selectedDepartmentClassIds = selectedClassIds.filter((id) => options.some((schoolClass) => schoolClass.id === id));

  function toggleClass(classId: string) {
    setSelectedClassIds((current) => current.includes(classId)
      ? current.filter((id) => id !== classId)
      : [...current, classId]);
    setMessage("");
  }

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(role === "teacher"
          ? { action: "set_teacher_classes", userId, departmentId: selectedDepartment, classIds: selectedDepartmentClassIds }
          : { action: "set_class", userId, classId: selectedClass }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; classCount?: number };
      if (!response.ok) throw new Error(result.error ?? `Could not assign class (HTTP ${response.status}).`);
      setMessage(role === "teacher"
        ? `Teacher assigned to ${result.classCount ?? selectedDepartmentClassIds.length} specific class${(result.classCount ?? selectedDepartmentClassIds.length) === 1 ? "" : "es"}.`
        : "Department and class assignment saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this class assignment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid min-w-64 gap-2">
      <select
        className="glass rounded-lg px-2 py-2 text-xs"
        aria-label="Language department for class assignment"
        value={selectedDepartment}
        onChange={(event) => {
          const nextDepartment = event.target.value;
          setSelectedDepartment(nextDepartment);
          setSelectedClass("");
          if (role === "teacher") setSelectedClassIds((current) => current.filter((id) => classes.some((schoolClass) => schoolClass.id === id && schoolClass.departmentId === nextDepartment)));
          setMessage("");
        }}
      >
        <option value="">Choose a language department</option>
        {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
      </select>
      {role === "teacher" ? (
        <>
          <fieldset className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border border-[var(--border)] p-2 text-xs" disabled={!selectedDepartment}>
            <legend className="px-1">Specific classes assigned to this teacher</legend>
            {teacherOptions.length ? teacherOptions.map((schoolClass) => <label key={schoolClass.id} className="flex items-start gap-2 py-1">
              <input type="checkbox" checked={selectedClassIds.includes(schoolClass.id)} onChange={() => toggleClass(schoolClass.id)} />
              <span>{schoolClass.name}</span>
            </label>) : <span className="opacity-70">No unassigned classes in this department. Create a class first or free one from its current teacher.</span>}
          </fieldset>
          <span className="text-xs opacity-70">Each class can have one teacher. Classes owned by another teacher are excluded to prevent scheduling collisions.</span>
        </>
      ) : (
        <select
          className="glass rounded-lg px-2 py-2 text-xs"
          aria-label="Enrolled class"
          value={selectedClass}
          disabled={!selectedDepartment}
          onChange={(event) => { setSelectedClass(event.target.value); setMessage(""); }}
        >
          <option value="">{selectedDepartment ? "Choose a class" : "Choose a department first"}</option>
          {options.filter((schoolClass) => Boolean(schoolClass.teacherId)).map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
        </select>
      )}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || (role === "teacher"
          ? !selectedDepartment
          : !selectedClass)}
        className="glass w-fit rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
      >
        {saving ? "Saving…" : role === "teacher" ? "Save teaching assignment" : "Save class / level"}
      </button>
      {role === "student" && <span className="max-w-64 text-xs opacity-70">Saving confirms this student’s class and reconciles duplicate active enrollments so the portal and admin show the same level.</span>}
      {message && <span role="status" className="max-w-64 text-xs opacity-75">{message}</span>}
    </div>
  );
}
