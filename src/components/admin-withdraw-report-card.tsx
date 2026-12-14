"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function AdminWithdrawReportCard({ studentId, studentName }: { studentId: string; studentName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function withdraw() {
    const reason = window.prompt(`Why are you withdrawing ${studentName}'s published report card?`)?.trim();
    if (!reason) return;
    if (reason.length < 5) { setMessage("Please enter a reason of at least 5 characters."); return; }
    if (!window.confirm(`Withdraw ${studentName}'s published report card? The saved marks will return to admin review.`)) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/students/${studentId}/report-card`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not withdraw the report card.");
      setMessage("Withdrawn");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not withdraw the report card.");
    } finally { setBusy(false); }
  }

  return <span className="inline-flex items-center gap-2">
    <button type="button" className="glass rounded-xl px-4 py-2 font-semibold" disabled={busy} onClick={() => void withdraw()}>{busy ? "Withdrawing…" : "Delete / rectify"}</button>
    {message && <span role="status" className="max-w-48 text-xs opacity-75">{message}</span>}
  </span>;
}
