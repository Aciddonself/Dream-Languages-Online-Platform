"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

export function PublishedReportCardPreview({ studentId, studentName }: { studentId: string; studentName: string }) {
  const [previewUrl, setPreviewUrl] = useState("");

  const reportUrl = `/api/admin/students/${encodeURIComponent(studentId)}/report-card`;
  const dialog = previewUrl && typeof document !== "undefined" ? createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/80 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label={`Published report card for ${studentName}`}>
      <section className="flex h-[calc(100dvh-1rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl sm:h-[min(92vh,1050px)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5 sm:py-4 dark:border-slate-700 dark:bg-slate-900">
          <h2 className="min-w-0 truncate text-sm font-semibold sm:text-base">Published report card · {studentName}</h2>
          <button type="button" className="glass shrink-0 rounded-lg px-3 py-2 text-sm font-semibold" onClick={() => setPreviewUrl("")}>Close</button>
        </header>
        <iframe className="min-h-0 w-full flex-1 bg-white" src={previewUrl} title={`Published report card for ${studentName}`} />
      </section>
    </div>,
    document.body,
  ) : null;

  return <>
    <button type="button" className="glass rounded-xl px-4 py-2 font-semibold" onClick={() => setPreviewUrl(`${reportUrl}?preview=${Date.now()}`)}>
      Preview PDF
    </button>
    {dialog}
  </>;
}
