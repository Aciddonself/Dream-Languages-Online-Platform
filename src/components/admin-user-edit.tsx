"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type DepartmentOption = { id: string; name: string };

export function AdminUserEdit({
  user,
  departments,
  disabled = false,
  departmentLocked = false,
}: {
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; departmentId: string | null; address?: string | null; dateOfBirth?: string | null; gender?: string | null; age?: number | null; nationality?: string | null; nextOfKinName?: string | null; nextOfKinRelationship?: string | null; nextOfKinPhone?: string | null; nextOfKinAddress?: string | null; studyFormat?: string | null; studyDurationMonths?: number | null; requestedIntake?: string | null; isInternational?: boolean | null; role?: string };
  departments: DepartmentOption[];
  disabled?: boolean;
  departmentLocked?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [gender, setGender] = useState(user.gender ?? "");
  const [age, setAge] = useState(user.age == null ? "" : String(user.age));
  const [departmentId, setDepartmentId] = useState(user.departmentId ?? "");
  const [address, setAddress] = useState(user.address ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth ?? "");
  const [nationality, setNationality] = useState(user.nationality ?? "");
  const [nextOfKinName, setNextOfKinName] = useState(user.nextOfKinName ?? "");
  const [nextOfKinRelationship, setNextOfKinRelationship] = useState(user.nextOfKinRelationship ?? "");
  const [nextOfKinPhone, setNextOfKinPhone] = useState(user.nextOfKinPhone ?? "");
  const [nextOfKinAddress, setNextOfKinAddress] = useState(user.nextOfKinAddress ?? "");
  const [studyFormat, setStudyFormat] = useState(user.studyFormat ?? "");
  const [studyDurationMonths, setStudyDurationMonths] = useState(user.studyDurationMonths == null ? "" : String(user.studyDurationMonths));
  const [requestedIntake, setRequestedIntake] = useState(user.requestedIntake ?? "");
  const [isInternational, setIsInternational] = useState(Boolean(user.isInternational));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit_profile", userId: user.id, firstName, lastName, phone, departmentId,
          address, dateOfBirth, gender: gender || null, age: age ? Number(age) : null, nationality, nextOfKinName, nextOfKinRelationship, nextOfKinPhone, nextOfKinAddress,
          ...(user.role === "student" || user.role === "applicant" ? {
            studyFormat, studyDurationMonths: studyDurationMonths === "" ? null : Number(studyDurationMonths), requestedIntake, isInternational,
          } : {}),
        }),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? `Could not update user (HTTP ${response.status}).`);
      setMessage("User details saved.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save user details.");
    } finally {
      setBusy(false);
    }
  }

  if (disabled) return <span className="text-xs opacity-60">Protected account</span>;

  return (
    <div className="min-w-64 space-y-2">
      <button type="button" className="glass rounded-lg px-3 py-1.5 text-xs font-semibold" onClick={() => setOpen((value) => !value)}>
        {open ? "Cancel edit" : "Edit user"}
      </button>
      {open && <div className="grid min-w-64 gap-2 rounded-lg border border-[var(--border)] bg-[var(--portal-surface)] p-3 shadow-lg">
        <label className="grid gap-1 text-xs">First name<input className="glass rounded-md px-2 py-1.5" value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={100} required /></label>
        <label className="grid gap-1 text-xs">Last name<input className="glass rounded-md px-2 py-1.5" value={lastName} onChange={(event) => setLastName(event.target.value)} maxLength={100} required /></label>
        <label className="grid gap-1 text-xs">Phone<input className="glass rounded-md px-2 py-1.5" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} /></label>
        <label className="grid gap-1 text-xs">Gender<select className="glass rounded-md px-2 py-1.5" value={gender} onChange={(event) => setGender(event.target.value)}><option value="">Not recorded</option><option value="female">Female</option><option value="male">Male</option></select></label>
        <label className="grid gap-1 text-xs">Age<input className="glass rounded-md px-2 py-1.5" type="number" min="5" max="120" value={age} onChange={(event) => setAge(event.target.value)} /></label>
        <label className="grid gap-1 text-xs">Date of birth<input className="glass rounded-md px-2 py-1.5" type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} /></label>
        <label className="grid gap-1 text-xs">Nationality<input className="glass rounded-md px-2 py-1.5" value={nationality} onChange={(event) => setNationality(event.target.value)} maxLength={100} /></label>
        <label className="grid gap-1 text-xs">Residence<textarea className="glass rounded-md px-2 py-1.5" value={address} onChange={(event) => setAddress(event.target.value)} maxLength={500} rows={2} /></label>
        <fieldset className="grid gap-2 rounded-lg border border-[var(--border)] p-2">
          <legend className="px-1 text-xs font-semibold">Next of kin</legend>
          <label className="grid gap-1 text-xs">Name<input className="glass rounded-md px-2 py-1.5" value={nextOfKinName} onChange={(event) => setNextOfKinName(event.target.value)} maxLength={160} /></label>
          <label className="grid gap-1 text-xs">Relationship<input className="glass rounded-md px-2 py-1.5" value={nextOfKinRelationship} onChange={(event) => setNextOfKinRelationship(event.target.value)} maxLength={100} /></label>
          <label className="grid gap-1 text-xs">Phone<input className="glass rounded-md px-2 py-1.5" value={nextOfKinPhone} onChange={(event) => setNextOfKinPhone(event.target.value)} maxLength={40} /></label>
          <label className="grid gap-1 text-xs">Address<textarea className="glass rounded-md px-2 py-1.5" value={nextOfKinAddress} onChange={(event) => setNextOfKinAddress(event.target.value)} maxLength={500} rows={2} /></label>
        </fieldset>
        {(user.role === "student" || user.role === "applicant") && <fieldset className="grid gap-2 rounded-lg border border-[var(--border)] p-2">
          <legend className="px-1 text-xs font-semibold">Study details</legend>
          <label className="grid gap-1 text-xs">Study format<input className="glass rounded-md px-2 py-1.5" value={studyFormat} onChange={(event) => setStudyFormat(event.target.value)} maxLength={32} placeholder="Online, classroom, or hybrid" /></label>
          <label className="grid gap-1 text-xs">Duration in months<input className="glass rounded-md px-2 py-1.5" type="number" min="0" max="60" value={studyDurationMonths} onChange={(event) => setStudyDurationMonths(event.target.value)} placeholder="0 means full level" /></label>
          <label className="grid gap-1 text-xs">Requested intake<input className="glass rounded-md px-2 py-1.5" value={requestedIntake} onChange={(event) => setRequestedIntake(event.target.value)} maxLength={64} /></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={isInternational} onChange={(event) => setIsInternational(event.target.checked)} />International student</label>
        </fieldset>}
        {departmentLocked
          ? <p className="text-xs opacity-75">Change the language department using the assigned class selector.</p>
          : <label className="grid gap-1 text-xs">Language department<select className="glass rounded-md px-2 py-1.5" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
            <option value="">No department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select></label>}
        <button type="button" onClick={() => void save()} disabled={busy || !firstName.trim() || !lastName.trim()} className="glass rounded-md px-3 py-1.5 text-xs font-semibold disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
      </div>}
      {message && <span role="status" className="block max-w-64 text-xs opacity-75">{message}</span>}
    </div>
  );
}
