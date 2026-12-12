"use client";

import { useMemo, useState } from "react";

const skillFields = [
  { key: "listening", label: "Listening" },
  { key: "speaking", label: "Speaking" },
  { key: "writing", label: "Writing" },
  { key: "grammar", label: "Grammar" },
] as const;

export function SkillMarksFields({ namePrefix = "" }: { namePrefix?: string }) {
  const [marks, setMarks] = useState<Record<(typeof skillFields)[number]["key"], string>>({ listening: "", speaking: "", writing: "", grammar: "" });
  const total = useMemo(() => {
    const values = skillFields.map((field) => marks[field.key]);
    if (values.some((value) => value === "")) return null;
    return values.reduce((sum, value) => sum + Number(value), 0);
  }, [marks]);

  return <fieldset className="grid gap-3 rounded-2xl border border-[var(--border)] p-4 md:col-span-2">
    <legend className="px-2 text-sm font-semibold">Language skill marks · 25 marks each</legend>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {skillFields.map((field) => {
        const name = namePrefix ? `${namePrefix}${field.label}` : field.key;
        return <label key={field.key} className="grid gap-1 text-sm font-medium">
          {field.label} <span className="text-xs opacity-65">out of 25</span>
          <input className="glass w-full rounded-xl px-3 py-2.5" name={name} type="number" min={0} max={25} step={1} required value={marks[field.key]} onChange={(event) => setMarks((current) => ({ ...current, [field.key]: event.target.value }))} />
        </label>;
      })}
    </div>
    <p className="rounded-xl bg-[var(--surface-strong)] px-4 py-3 text-sm" aria-live="polite">
      Total marks: <strong className="text-lg">{total === null ? "—" : `${total} / 100`}</strong>
      {total !== null && <span className="ml-2 opacity-70">({total}%)</span>}
    </p>
  </fieldset>;
}
