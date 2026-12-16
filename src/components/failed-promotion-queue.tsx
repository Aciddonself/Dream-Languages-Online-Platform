"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type FailedPromotion = {
  id: string;
  studentId: string;
  studentName: string;
  registrationNumber: string | null;
  className: string;
  examTitle: string;
  score: number | null;
  promotionReason: string | null;
};

export function FailedPromotionQueue({ results }: { results: FailedPromotion[] }) {
  const router = useRouter();
  const [conditions, setConditions] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function promote(result: FailedPromotion) {
    setError("");
    setMessage("");
    setBusyId(result.id);
    try {
      const response = await fetch(`/api/academic/results/${result.id}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ improvementCondition: conditions[result.id]?.trim() ?? "" }),
      });
      const data = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not promote this student.");
      setMessage(data.message ?? `${result.studentName} was promoted.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not promote this student.");
    } finally {
      setBusyId("");
    }
  }

  if (!results.length) return <p className="rounded-xl border border-white/10 p-4 text-sm opacity-70">No failed final results are awaiting an admin promotion decision.</p>;

  return <div className="space-y-4">
    {results.map((result) => <article key={result.id} className="grid gap-4 rounded-2xl border border-amber-700/20 bg-amber-50/40 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
      <div>
        <h3 className="font-semibold">{result.studentName}</h3>
        <p className="text-sm opacity-75">{result.registrationNumber ?? "Registration number pending"} · Current class: {result.className}</p>
        <p className="mt-2 text-sm">{result.examTitle} · Final exam score: <strong>{result.score ?? "—"}/100</strong></p>
        <p className="mt-2 text-sm font-medium text-amber-800">The student remains at this level unless an administrator approves a manual promotion.</p>
        {result.promotionReason && <p className="mt-1 text-xs opacity-70">{result.promotionReason}</p>}
      </div>
      <div className="grid content-start gap-2">
        <label htmlFor={`promotion-condition-${result.id}`} className="text-sm font-semibold">Condition for improvement in the next level</label>
        <textarea
          id={`promotion-condition-${result.id}`}
          value={conditions[result.id] ?? ""}
          onChange={(event) => setConditions((current) => ({ ...current, [result.id]: event.target.value }))}
          maxLength={1000}
          rows={3}
          placeholder="Example: Attend weekly support sessions and achieve at least 70% in the first progress test."
          className="min-h-24 rounded-xl border border-slate-300 bg-white/80 p-3 text-sm text-slate-900"
        />
        <button
          type="button"
          disabled={busyId === result.id || (conditions[result.id]?.trim().length ?? 0) < 8}
          onClick={() => void promote(result)}
          className="glass rounded-xl px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >{busyId === result.id ? "Promoting…" : "Approve manual promotion"}</button>
      </div>
    </article>)}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
  </div>;
}
