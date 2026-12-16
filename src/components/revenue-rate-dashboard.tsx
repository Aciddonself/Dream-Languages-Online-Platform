"use client";

import { useMemo, useState } from "react";
import { GlassCard } from "@/components/ui/glass";

export type RevenuePeriod = { key: string; label: string; currency: string; amount: number };

export function RevenueRateDashboard({ periods }: { periods: RevenuePeriod[] }) {
  const currencies = useMemo(() => [...new Set(periods.map((period) => period.currency))], [periods]);
  const [currency, setCurrency] = useState(currencies[0] ?? "UGX");
  const visible = periods.filter((period) => period.currency === currency);
  const [selectedKey, setSelectedKey] = useState(visible.at(-1)?.key ?? "");
  const current = visible.find((period) => period.key === selectedKey) ?? visible.at(-1);
  const currentIndex = current ? visible.findIndex((period) => period.key === current.key) : -1;
  const previous = currentIndex > 0 ? visible[currentIndex - 1] : null;
  const delta = current && previous && previous.amount > 0 ? ((current.amount - previous.amount) / previous.amount) * 100 : null;
  const max = Math.max(1, ...visible.map((period) => period.amount));

  return (
    <GlassCard className="mb-6 p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-semibold">Verified revenue by month</h2><p className="text-sm opacity-65">Choose a month to compare its verified collections with the previous month.</p></div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Revenue currency">
          {currencies.map((item) => <button key={item} type="button" aria-pressed={currency === item} onClick={() => { setCurrency(item); setSelectedKey(periods.filter((period) => period.currency === item).at(-1)?.key ?? ""); }} className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${currency === item ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/15" : "border-white/15"}`}>{item}</button>)}
        </div>
      </div>
      {visible.length ? <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" role="group" aria-label="Select a revenue month">
          {visible.map((period) => {
            const height = Math.max(8, Math.round((period.amount / max) * 100));
            return <button key={period.key} type="button" aria-pressed={current?.key === period.key} onClick={() => setSelectedKey(period.key)} className={`group flex min-h-36 flex-col justify-end rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${current?.key === period.key ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10" : "border-white/10 bg-white/[0.03]"}`}>
              <span className="mb-2 text-xs font-semibold opacity-70">{period.label}</span><span className="mb-2 text-sm font-bold tabular-nums">{period.amount.toLocaleString()}</span>
              <span className="flex h-14 items-end rounded-lg bg-white/5 p-1"><span className="w-full rounded-md bg-[var(--brand-accent)] transition-[height]" style={{ height: `${height}%` }} /></span>
            </button>;
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3" aria-live="polite">
          <div><span className="text-sm opacity-65">{current?.label ?? "Selected month"}</span><div className="text-xl font-bold tabular-nums">{currency} {current?.amount.toLocaleString() ?? "0"}</div></div>
          <div className="text-right text-sm">{previous ? <><span className="opacity-65">Compared with {previous.label}</span><div className={`font-semibold ${delta === null ? "" : delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}>{delta === null ? "No prior revenue" : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}%`}</div></> : <span className="opacity-65">No earlier month to compare</span>}</div>
        </div>
      </> : <p className="rounded-xl border border-white/10 p-4 text-sm opacity-65">No verified revenue has been recorded in the last six months. Pending payments are excluded.</p>}
    </GlassCard>
  );
}
