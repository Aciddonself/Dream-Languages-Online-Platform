"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function AdminStudentStudyMode({ userId, studyMode }: { userId: string; studyMode: string | null }) {
  const [value, setValue] = useState(studyMode ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function save(next: string) {
    setValue(next); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set_study_mode", userId, studyMode: next || null }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not update study mode.");
      setMessage("Saved"); router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update study mode.");
      setValue(studyMode ?? "");
    } finally { setBusy(false); }
  }

  return <div className="grid min-w-36 gap-1">
    <select aria-label="Student study mode" className="glass rounded-lg px-2 py-1.5 text-xs" value={value} disabled={busy} onChange={(event) => void save(event.target.value)}>
      <option value="">Choose mode</option><option value="physical">Physical</option><option value="online">Online</option>
    </select>
    {message && <span role="status" className="max-w-40 text-[10px] opacity-70">{message}</span>}
  </div>;
}
