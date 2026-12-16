"use client";

import { useMemo, useState } from "react";
import { getLanguageAssessment } from "@/lib/language-assessments";

export function SkillMarksFields({ namePrefix = "", departmentCode = "ENG" }: { namePrefix?: string; departmentCode?: string }) {
  const config = getLanguageAssessment(departmentCode);
  const [marks, setMarks] = useState<Record<string, string>>({ listening: "", speaking: "", writing: "", reading: "" });
  const total = useMemo(() => {
    const values = config.modules.map((field) => marks[field.key] ?? "");
    if (values.some((value) => value === "")) return null;
    const core = values.reduce((sum, value) => sum + Number(value), 0);
    const hasTranslation = Boolean(marks.translation);
    return { raw: core + (hasTranslation ? Number(marks.translation) : 0), denominator: hasTranslation ? 125 : 100 };
  }, [config, marks]);

  return <fieldset className="grid gap-3 rounded-2xl border border-[var(--border)] p-4 md:col-span-2">
    <legend className="px-2 text-sm font-semibold">{departmentCode === "GER" ? "Deutsche Sprachmodule" : "Language skill marks"} · 25 marks each</legend>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {config.modules.map((field) => {
        const name = namePrefix ? `${namePrefix}${field.key[0].toUpperCase()}${field.key.slice(1)}` : field.key;
        return <label key={field.key} className="grid gap-1 text-sm font-medium">
          {field.label} <span className="text-xs opacity-65">out of 25</span>
          <input className="glass w-full rounded-xl px-3 py-2.5" name={name} type="number" min={0} max={25} step={1} required value={marks[field.key] ?? ""} onChange={(event) => setMarks((current) => ({ ...current, [field.key]: event.target.value }))} />
        </label>;
      })}
      {config.advancedModule && <label className="grid gap-1 text-sm font-medium">
        {config.advancedModule.label} <span className="text-xs opacity-65">optional · out of 25; include for the matching advanced exam</span>
        <input className="glass w-full rounded-xl px-3 py-2.5" name={namePrefix ? `${namePrefix}Translation` : "translation"} type="number" min={0} max={25} step={1} value={marks.translation ?? ""} onChange={(event) => setMarks((current) => ({ ...current, translation: event.target.value }))} />
      </label>}
    </div>
    <p className="rounded-xl bg-[var(--surface-strong)] px-4 py-3 text-sm" aria-live="polite">
      {departmentCode === "GER" ? "Summe" : "Total marks"}: <strong className="text-lg">{total === null ? "—" : `${total.raw} / ${total.denominator}`}</strong>
      {total !== null && <span className="ml-2 opacity-70">({Math.round(total.raw / total.denominator * 100)}%)</span>}
      <span className="ml-2 opacity-70">· {departmentCode === "GER" ? "Bestanden ab 60%" : `Pass mark ${config.passMark}%`}</span>
    </p>
    {departmentCode === "GER" && <p className="text-xs opacity-65">{config.framework}</p>}
  </fieldset>;
}
