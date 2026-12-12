"use client";

import { useEffect, useState, type FormEvent } from "react";
import { GlassCard } from "@/components/ui/glass";

type Invoice = { id: string; invoiceNumber: string; recipientName: string; purpose: string; amount: number; currency: string; paidAt: string };
const today = new Date().toISOString().slice(0, 10);

export function FinanceOutgoingInvoiceForm() {
  const [rows, setRows] = useState<Invoice[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  async function load() { const response = await fetch("/api/finance/outgoing-invoices", { cache: "no-store" }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Could not load outgoing payments."); setRows(data.invoices ?? []); }
  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load outgoing payments.")); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const formElement = event.currentTarget; setBusy(true); setError(""); setNotice(""); const form = new FormData(formElement);
    try { const response = await fetch("/api/finance/outgoing-invoices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipientName: form.get("recipientName"), recipientEmail: form.get("recipientEmail"), recipientPhone: form.get("recipientPhone"), purpose: form.get("purpose"), amount: Number(form.get("amount")), currency: form.get("currency"), paymentReference: form.get("paymentReference"), paidAt: `${form.get("paidAt")}T12:00:00.000Z` }) }); const data = await response.json(); if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not record payment."); setNotice(data.message); formElement.reset(); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not record payment."); } finally { setBusy(false); }
  }
  return <div className="grid gap-5">{error && <p role="alert" className="rounded-xl bg-red-500/10 p-3">{error}</p>}{notice && <p role="status" className="rounded-xl bg-emerald-500/10 p-3">{notice}</p>}
    <GlassCard className="p-5"><h2 className="mb-4 font-semibold">Record a payment DLA made</h2><form onSubmit={(event) => void submit(event)} className="grid gap-3 md:grid-cols-2">
      <label className="grid gap-1 text-sm">Paid to<input className="glass rounded-xl px-3 py-2.5" name="recipientName" required maxLength={180} /></label>
      <label className="grid gap-1 text-sm">Recipient email<input className="glass rounded-xl px-3 py-2.5" type="email" name="recipientEmail" maxLength={255} /></label>
      <label className="grid gap-1 text-sm">Phone<input className="glass rounded-xl px-3 py-2.5" name="recipientPhone" maxLength={40} /></label>
      <label className="grid gap-1 text-sm">Purpose / description<input className="glass rounded-xl px-3 py-2.5" name="purpose" required maxLength={1000} /></label>
      <label className="grid gap-1 text-sm">Amount<input className="glass rounded-xl px-3 py-2.5" name="amount" type="number" min="1" step="1" required /></label>
      <label className="grid gap-1 text-sm">Currency<select className="glass rounded-xl px-3 py-2.5" name="currency"><option>UGX</option><option>USD</option><option>EUR</option><option>GBP</option></select></label>
      <label className="grid gap-1 text-sm">Payment reference<input className="glass rounded-xl px-3 py-2.5" name="paymentReference" maxLength={160} /></label>
      <label className="grid gap-1 text-sm">Date paid<input className="glass rounded-xl px-3 py-2.5" name="paidAt" type="date" defaultValue={today} required /></label>
      <button disabled={busy} className="btn-glass btn-glass-primary rounded-xl px-4 py-3 font-semibold disabled:opacity-50 md:col-span-2">{busy ? "Saving…" : "Record payment and create receipt"}</button>
    </form></GlassCard>
    <div className="grid gap-3"><h2 className="font-semibold">Recent outgoing payments</h2>{rows.map((row) => <GlassCard key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><strong>{row.invoiceNumber}</strong><p className="text-sm">{row.recipientName} · {row.purpose}</p><p className="text-xs opacity-65">{row.currency} {Number(row.amount).toLocaleString()} · {new Date(row.paidAt).toLocaleDateString()}</p></div><a className="btn-glass rounded-xl px-3 py-2 text-sm font-semibold" href={`/api/finance/outgoing-invoices/${row.id}`}>Download paid receipt</a></GlassCard>)}{!rows.length && <GlassCard className="p-4 text-sm opacity-65">No outgoing payments recorded.</GlassCard>}</div>
  </div>;
}
