"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { GlassButton, GlassInput } from "@/components/ui/glass";
import { PasswordInput } from "@/components/ui/password-input";
import { prepareProfilePhoto } from "@/lib/prepare-profile-photo";

type DepartmentOption = { id: string; name: string };
type ClassOption = { id: string; name: string; departmentId: string | null; departmentName: string | null; teacherId: string | null };

export function AdminUserCreate({ canCreateAdmin = false, departments = [], classes = [] }: { canCreateAdmin?: boolean; departments?: DepartmentOption[]; classes?: ClassOption[] }) {
  const router = useRouter();
  const photoInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    email: "",
    password: "",
    firstName: "",
    lastName: "",
    role: "student",
    departmentId: "",
    classId: "",
    teacherClassIds: [] as string[],
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (form.role === "teacher" && !form.teacherClassIds.length) {
      const text = "Choose at least one specific class for this teacher.";
      setError(text);
      toast.error(text);
      return;
    }
    setLoading(true);
    try {
      const payload = new FormData();
      const { teacherClassIds, ...formFields } = form;
      for (const [key, value] of Object.entries(formFields)) payload.set(key, value);
      for (const classId of teacherClassIds) payload.append("teacherClassId", classId);
      const photo = photoInput.current?.files?.[0];
      if (photo) payload.set("profilePhoto", await prepareProfilePhoto(photo));
      const response = await fetch("/api/admin/users", {
        method: "POST",
        body: payload,
      });
      const result = await response.json().catch(() => ({})) as { error?: string | { formErrors?: string[]; fieldErrors?: Record<string, string[]> }; user?: { registrationNumber?: string } };
      if (!response.ok) {
        const text = typeof result.error === "string" ? result.error
          : result.error?.formErrors?.[0] ?? Object.values(result.error?.fieldErrors ?? {}).flat()[0]
          ?? `The server could not create this account (HTTP ${response.status}). Please try again.`;
        setError(text);
        toast.error(text);
        return;
      }
      const roleLabel = ({ admin: "Admin", student: "Student", applicant: "Applicant", teacher: "Teacher", finance: "Finance officer", head_academics: "Head of Academics", guest: "Community member" } as Record<string, string>)[form.role] ?? "User";
      const name = `${form.firstName} ${form.lastName}`.trim();
      const message = result.user?.registrationNumber
        ? `${roleLabel} ${name} created. Registration number: ${result.user.registrationNumber}`
        : `${roleLabel} ${name} created successfully.`;
      setSuccess(message);
      toast.success(message);
      setForm({ email: "", password: "", firstName: "", lastName: "", role: "student", departmentId: "", classId: "", teacherClassIds: [] });
      if (photoInput.current) photoInput.current.value = "";
      router.refresh();
    } catch (createError) {
      const text = createError instanceof Error ? createError.message : "Unable to create account. Check your connection and try again.";
      setError(text);
      toast.error(text);
    } finally {
      setLoading(false);
    }
  }

  const needsLanguage = ["student", "applicant", "teacher"].includes(form.role);
  const availableClasses = classes.filter((schoolClass) => schoolClass.departmentId === form.departmentId && Boolean(schoolClass.teacherId));
  const availableTeacherClasses = classes.filter((schoolClass) => schoolClass.departmentId === form.departmentId && !schoolClass.teacherId);

  function toggleTeacherClass(classId: string) {
    setForm((current) => ({
      ...current,
      teacherClassIds: current.teacherClassIds.includes(classId)
        ? current.teacherClassIds.filter((id) => id !== classId)
        : [...current.teacherClassIds, classId],
    }));
  }

  return (
    <div className="admin-user-create-scroll -mx-4 overflow-x-auto px-4 pb-3" role="region" aria-label="Add user form. Scroll horizontally to see all fields." tabIndex={0}>
      <form onSubmit={submit} className="grid min-w-[1900px] grid-cols-[150px_150px_230px_230px_180px_250px_250px_250px_220px] items-end gap-3">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>First name</span>
          <GlassInput placeholder="First name" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>Last name</span>
          <GlassInput placeholder="Last name" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>Email address</span>
          <GlassInput type="email" placeholder="name@example.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>Temporary password</span>
          <PasswordInput placeholder="At least 10 characters" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={10} required />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>Account role</span>
          <select className="glass min-w-0 w-full px-3 py-2.5" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value, departmentId: "", classId: "", teacherClassIds: [] })}>
            <option value="student">Student</option>
            <option value="applicant">Applicant</option>
            <option value="teacher">Teacher</option>
            <option value="finance">Finance</option>
            <option value="head_academics">Head of Academics</option>
            <option value="guest">Community member</option>
            {canCreateAdmin && <option value="admin">Admin</option>}
          </select>
        </label>
        {form.role === "student" && (
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
            <span>Passport photo <span className="font-normal">(required)</span></span>
            <input ref={photoInput} className="min-w-0 max-w-full text-sm" type="file" accept="image/jpeg,image/png,image/webp" required />
          </label>
        )}
        {form.role === "guest" && <p className="rounded-lg border border-[var(--border)] p-2 text-xs opacity-75">Community accounts can only access discussions, shared links, and scheduled community meetings. They are not school students and cannot be assigned fees, classes, or attendance.</p>}
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          <span>Language department{needsLanguage ? " (required)" : " (optional)"}</span>
          <select
            className="glass min-w-0 w-full px-3 py-2.5"
            value={form.departmentId}
            onChange={(event) => setForm({ ...form, departmentId: event.target.value, classId: "", teacherClassIds: [] })}
            required={needsLanguage}
          >
            <option value="">Choose a language department</option>
            {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        </label>
        {form.role === "teacher" && (
          <fieldset className="grid max-h-48 min-w-0 gap-1 overflow-y-auto rounded-xl border border-[var(--border)] p-3 text-sm sm:col-span-2" disabled={!form.departmentId}>
            <legend className="px-1 font-semibold">Specific classes assigned to this teacher</legend>
            {availableTeacherClasses.length ? availableTeacherClasses.map((schoolClass) => <label key={schoolClass.id} className="flex items-center gap-2 py-1 font-medium">
              <input type="checkbox" checked={form.teacherClassIds.includes(schoolClass.id)} onChange={() => toggleTeacherClass(schoolClass.id)} />
              <span>{schoolClass.name}{schoolClass.departmentName ? ` · ${schoolClass.departmentName}` : ""}</span>
            </label>) : <span className="text-xs font-normal opacity-70">No unassigned classes are available in this department. Create a class or free one from its current teacher first.</span>}
            <span className="text-xs font-normal opacity-70 sm:col-span-2">Each class is assigned to one teacher to prevent scheduling collisions.</span>
          </fieldset>
        )}
        {form.role === "student" && (
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
            <span>Enrolled class <span className="font-normal">(required)</span></span>
            <select className="glass min-w-0 w-full px-3 py-2.5" value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })} required disabled={!form.departmentId}>
              <option value="">{!form.departmentId ? "Choose a language first" : availableClasses.length ? "Choose a teacher assigned class" : "No teacher assigned classes available"}</option>
              {availableClasses.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}{schoolClass.departmentName ? ` · ${schoolClass.departmentName}` : ""}</option>)}
            </select>
          </label>
        )}
        <GlassButton type="submit" className="min-h-11 w-full" disabled={loading}>
          {loading ? "Creating..." : "Create user"}
        </GlassButton>
        {error && <p className="col-span-full text-sm text-[var(--danger)]" role="alert">{String(error)}</p>}
        {success && <p className="col-span-full text-sm text-[var(--success)]" role="status">{success}</p>}
      </form>
    </div>
  );
}
