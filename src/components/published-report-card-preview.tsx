"use client";

import { useEffect, useState } from "react";

export function PublishedReportCardPreview({ studentId, studentName }: { studentId: string; studentName: string }) {
  const [pdfUrl, setPdfUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  }, [pdfUrl]);

  async function preview() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/students/${encodeURIComponent(studentId)}/report-card`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok || !contentType.toLowerCase().includes("application/pdf")) {
        const details = contentType.toLowerCase().includes("application/json")
          ? await response.json().catch(() => null)
          : null;
        throw new Error(typeof details?.error === "string" ? details.error : `The report card could not be opened (HTTP ${response.status}).`);
      }
      const pdf = await response.blob();
      if (pdf.size < 5 || (await pdf.slice(0, 5).text()) !== "%PDF-") {
        throw new Error("The server response is not a readable PDF. Try downloading it or check the Railway runtime logs.");
      }
      const nextUrl = URL.createObjectURL(pdf);
      setPdfUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return nextUrl;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The report card could not be opened. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function close() {
    setPdfUrl("");
    setError("");
  }

  return <>
    <button type="button" className="glass rounded-xl px-4 py-2 font-semibold disabled:opacity-60" onClick={() => void preview()} disabled={loading}>
      {loading ? "Opening…" : "Preview PDF"}
    </button>
    {(pdfUrl || error) && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Published report card for ${studentName}`}>
      <section className="flex h-[min(92vh,1050px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] p-4">
          <h2 className="font-semibold">Published report card · {studentName}</h2>
          <button type="button" className="glass rounded-lg px-3 py-2 font-semibold" onClick={close}>Close</button>
        </header>
        {error ? <p role="alert" className="m-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700">{error}</p>
          : <iframe className="min-h-0 flex-1 bg-white" src={pdfUrl} title={`Published report card for ${studentName}`} />}
      </section>
    </div>}
  </>;
}
