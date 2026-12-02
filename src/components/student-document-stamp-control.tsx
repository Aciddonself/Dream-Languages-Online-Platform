"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { GlassCard } from "@/components/ui/glass";

export function StudentDocumentStampControl({
  studentId,
  stampedAt,
  stamperName,
  stamperTitle,
}: {
  studentId: string;
  stampedAt: string | null;
  stamperName: string | null;
  stamperTitle: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cleanName = (stamperName ?? "").replace(/\s+Taban\s*$/i, "").trim();
  const [name, setName] = useState(cleanName);
  const [title, setTitle] = useState(stamperTitle ?? "");

  async function stampDocuments() {
    if (name.trim().length < 2 || !title.trim()) {
      setError("Enter the authorized signatory name and title to print on the DLA stamp.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/academic/students/${studentId}/document-stamp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stamperName: name.trim(), stamperTitle: title.trim() }) });
      const data: { error?: string } = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Could not stamp the student documents.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the document-stamping service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid justify-items-start gap-1">
      {stampedAt ? (
        <span className="text-xs opacity-70">
          Stamped {stampedAt} by {cleanName || stamperName} · {stamperTitle}
        </span>
      ) : (
        <span className="text-xs text-[var(--warning)]">Not stamped</span>
      )}
      <label className="grid max-w-64 gap-1 text-xs font-semibold">Authorized signatory name
        <input className="glass rounded-lg px-2 py-1.5 text-sm" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="name" placeholder="e.g. Emmanuel Denis" />
      </label>
      <label className="grid max-w-64 gap-1 text-xs font-semibold">Signatory title
        <input className="glass rounded-lg px-2 py-1.5 text-sm" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={64} placeholder="e.g. Teacher, Head of Academics" />
      </label>
      <button
        className="text-sm font-semibold text-[var(--brand-primary)] hover:underline disabled:opacity-50"
        type="button"
        onClick={() => void stampDocuments()}
        disabled={busy || name.trim().length < 2 || !title.trim()}
      >
        {busy ? "Saving stamp…" : stampedAt ? "Update official stamp" : "Stamp ID and report cards"}
      </button>
      {error && <span className="max-w-60 text-xs text-[var(--danger)]" role="alert">{error}</span>}
    </div>
  );
}

const stampInks = [{ name: "Blue", value: "#173f8a" }, { name: "Black", value: "#20242a" }, { name: "Green", value: "#147348" }, { name: "Purple", value: "#663399" }];
const dateInks = [{ name: "Red", value: "#b3141c" }, { name: "Blue", value: "#173f8a" }, { name: "Black", value: "#20242a" }];
const stampMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function currentKampalaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function validStampDate(year: string, month: string, day: string) {
  if (!/^\d{4}$/.test(year) || !/^\d{1,2}$/.test(month) || !/^\d{1,2}$/.test(day)) return "";
  const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : "";
}

export function DocumentStampTool() {
  const initial = useMemo(() => currentKampalaDate(), []);
  const [year, setYear] = useState(initial.slice(0, 4));
  const [month, setMonth] = useState(String(Number(initial.slice(5, 7))));
  const [day, setDay] = useState(String(Number(initial.slice(8, 10))));
  const [stampInk, setStampInk] = useState(stampInks[0].value);
  const [dateInk, setDateInk] = useState(dateInks[0].value);
  const [file, setFile] = useState<File | null>(null);
  const [everyPage, setEveryPage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const date = validStampDate(year, month, day);
  const imageQuery = new URLSearchParams({ stampAsset: "png", date: date || initial, stampInk, dateInk });
  const stampPreview = `/api/admin/media?${imageQuery.toString()}`;
  const downloadLink = (format: "png" | "svg") => `/api/admin/media?${new URLSearchParams({ stampAsset: format, date: date || initial, stampInk, dateInk, download: "1" }).toString()}`;

  function useToday() {
    const today = currentKampalaDate();
    setYear(today.slice(0, 4)); setMonth(String(Number(today.slice(5, 7)))); setDay(String(Number(today.slice(8, 10))));
  }

  async function stampPdf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    if (!date) { setError("Choose a valid day, month and year first."); return; }
    if (!file) { setError("Choose a PDF memo or report to stamp."); return; }
    const form = new FormData();
    form.set("file", file); form.set("date", date); form.set("stampInk", stampInk); form.set("dateInk", dateInk); form.set("everyPage", String(everyPage));
    setBusy(true);
    try {
      const response = await fetch("/api/admin/media", { method: "POST", headers: { "x-dla-document-stamp": "1" }, body: form });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error ?? "The document could not be stamped.");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "dla-stamped-document.pdf";
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      const pages = response.headers.get("x-stamped-pages");
      setMessage(`Stamped PDF downloaded${pages ? ` with the DLA seal on ${pages} page${pages === "1" ? "" : "s"}` : ""}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The document could not be stamped."); }
    finally { setBusy(false); }
  }

  return <section id="stamp-documents" className="scroll-mt-24 space-y-4">
    <div>
      <h2 className="display-font text-2xl font-bold">Official DLA document stamp</h2>
      <p className="mt-1 max-w-3xl text-sm opacity-70">Prepare the circular school seal, choose its date and ink colours, then download the transparent stamp or apply it to a PDF memo or report. Stamping is restricted to Admin and the Head of Academics.</p>
    </div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
      <GlassCard className="grid min-h-[420px] place-items-center bg-white p-4 sm:p-7" strong>
        <img src={stampPreview} alt="Preview of the official DLA circular date stamp" className="block aspect-square w-full max-w-[620px] object-contain" />
      </GlassCard>
      <GlassCard className="grid gap-4 p-5 sm:p-6" strong>
        <div className="grid grid-cols-[0.8fr_1.4fr_1fr] gap-2">
          <label className="grid gap-1 text-sm font-semibold">Day
            <select className="glass min-w-0 rounded-lg px-3 py-2.5" value={day} onChange={(event) => setDay(event.target.value)}>{Array.from({ length: 31 }, (_, index) => String(index + 1)).map((value) => <option key={value} value={value}>{value.padStart(2, "0")}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Month
            <select className="glass min-w-0 rounded-lg px-3 py-2.5" value={month} onChange={(event) => setMonth(event.target.value)}>{stampMonths.map((value, index) => <option key={value} value={String(index + 1)}>{value}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Year
            <input className="glass min-w-0 rounded-lg px-3 py-2.5" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
          </label>
        </div>
        <button type="button" onClick={useToday} className="btn-glass rounded-lg px-4 py-2.5 font-semibold">Use today’s date</button>
        <label className="grid gap-1 text-sm font-semibold">Stamp ink colour
          <select className="glass rounded-lg px-3 py-2.5" value={stampInk} onChange={(event) => setStampInk(event.target.value)}>{stampInks.map((ink) => <option key={ink.value} value={ink.value}>{ink.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">Date ink colour
          <select className="glass rounded-lg px-3 py-2.5" value={dateInk} onChange={(event) => setDateInk(event.target.value)}>{dateInks.map((ink) => <option key={ink.value} value={ink.value}>{ink.name}</option>)}</select>
        </label>
        <a href={downloadLink("png")} className="btn-glass btn-glass-primary rounded-lg px-4 py-3 text-center font-bold">Download transparent PNG</a>
        <a href={downloadLink("svg")} className="btn-glass rounded-lg px-4 py-3 text-center font-semibold">Download SVG for printing</a>
        <p className="text-xs leading-5 opacity-70">The transparent PNG can be placed in Word and other document editors. It matches the stamp shown in the preview.</p>
      </GlassCard>
    </div>
    <GlassCard className="grid gap-4 p-5 sm:p-6" strong>
      <div>
        <h3 className="display-font text-xl font-bold">Stamp a memo or report PDF</h3>
        <p className="mt-1 text-sm opacity-70">The original is processed in memory and downloaded with the stamp at the lower right of the first page.</p>
      </div>
      <form onSubmit={stampPdf} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="grid gap-2 text-sm font-semibold">Choose PDF document
          <input className="glass block w-full rounded-lg px-3 py-2.5" type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <span className="text-xs font-normal opacity-65">PDF only, up to 15 MB and 60 pages.</span>
        </label>
        <button type="submit" disabled={busy || !file || !date} className="btn-glass btn-glass-primary rounded-lg px-5 py-3 font-bold disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Stamping PDF…" : "Stamp PDF and download"}</button>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={everyPage} onChange={(event) => setEveryPage(event.target.checked)} /> Stamp every page instead of only page one</label>
      </form>
      {message && <p role="status" className="rounded-lg border border-emerald-600/30 bg-emerald-500/10 p-3 text-sm text-emerald-800">{message}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-600/30 bg-red-500/10 p-3 text-sm text-red-800">{error}</p>}
    </GlassCard>
  </section>;
}
