"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import { GlassCard } from "@/components/ui/glass";

type LibraryMaterial = { id: string; title: string; description: string | null; type: string | null; fileName: string | null; fileSizeBytes: number | null; uploadComplete: boolean; createdAt: string };
const READABLE_MIME = new Set(["application/pdf", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "video/mp4", "video/webm"]);

async function json(response: Response) {
  return await response.json().catch(() => ({})) as { error?: string; materials?: LibraryMaterial[]; materialId?: string; path?: string; token?: string };
}

function sizeLabel(size: number | null) {
  if (!size) return "Size unavailable";
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
}

export function AdminLibraryMaterials() {
  const [rows, setRows] = useState<LibraryMaterial[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch("/api/admin/library/materials", { cache: "no-store" });
    const data = await json(response);
    if (!response.ok) throw new Error(data.error ?? "Could not load library materials.");
    setRows(data.materials ?? []);
  }

  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load library materials.")); }, []);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("file");
    if (!(file instanceof File)) { setError("Choose a resource to upload."); return; }
    if (file.size > 250 * 1024 * 1024) { setError("Choose a file smaller than 250 MB."); return; }
    if (!READABLE_MIME.has(file.type)) { setError("Choose a PDF, MP3, M4A, WAV, OGG, MP4 or WebM file. These formats can be read in the portal viewer."); return; }

    setBusy(true); setError(""); setNotice("");
    try {
      const preparedResponse = await fetch("/api/admin/library/materials", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_upload", title: values.get("title"), description: values.get("description"), fileName: file.name, contentType: file.type, fileSizeBytes: file.size }),
      });
      const prepared = await json(preparedResponse);
      if (!preparedResponse.ok || !prepared.materialId || !prepared.path || !prepared.token) throw new Error(prepared.error ?? "Could not prepare the upload.");

      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder-project.supabase.co",
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "placeholder-anon-key-for-builds-only",
        { auth: { autoRefreshToken: false, persistSession: false } },
      );
      const { error: uploadError } = await supabase.storage.from("class-materials").uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type, upsert: false });
      if (uploadError) throw new Error(uploadError.message);

      const completedResponse = await fetch("/api/admin/library/materials", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete_upload", materialId: prepared.materialId }),
      });
      const completed = await json(completedResponse);
      if (!completedResponse.ok) throw new Error(completed.error ?? "Upload finished but could not be published.");
      form.reset();
      setNotice("Library resource uploaded and is now available for students to request and read.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The library resource could not be uploaded.");
    } finally { setBusy(false); }
  }

  async function remove(item: LibraryMaterial) {
    if (!window.confirm(`Delete “${item.title}” from the school library? Existing borrow requests will also be removed.`)) return;
    setDeleting(item.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/library/materials", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ materialId: item.id }) });
      const data = await json(response);
      if (!response.ok) throw new Error(data.error ?? "Could not delete the resource.");
      setNotice("Library resource deleted.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete the resource."); }
    finally { setDeleting(""); }
  }

  return <section className="grid gap-4" aria-labelledby="library-material-heading">
    <div><h2 id="library-material-heading" className="font-semibold">School library resources</h2><p className="mt-1 text-sm opacity-70">Upload general resources for students. Students request access; after staff approval they can read in the portal without a download link.</p></div>
    <form onSubmit={(event) => void upload(event)} className="grid gap-3 rounded-xl border border-[var(--border)] bg-white/25 p-4 md:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold">Resource title<input className="glass rounded-lg px-3 py-2 font-normal" name="title" maxLength={160} required /></label>
      <label className="grid gap-1 text-sm font-semibold">Description<input className="glass rounded-lg px-3 py-2 font-normal" name="description" maxLength={2000} /></label>
      <label className="grid gap-1 text-sm font-semibold md:col-span-2">Resource file<input className="glass rounded-lg px-3 py-2 text-sm font-normal" name="file" type="file" accept=".pdf,.mp3,.m4a,.wav,.ogg,.mp4,.webm,application/pdf,audio/mpeg,audio/mp4,audio/wav,audio/ogg,video/mp4,video/webm" required /></label>
      <p className="text-xs opacity-65 md:col-span-2">PDF, audio or video · up to 250 MB · stored privately in Supabase. PDFs, audio and videos can be read or played in the student portal.</p>
      <button className="btn-glass btn-glass-primary w-fit rounded-xl px-4 py-2 font-semibold" type="submit" disabled={busy}>{busy ? "Uploading…" : "Upload library resource"}</button>
    </form>
    {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">{notice}</p>}
    <div className="grid gap-2">
      {rows.length ? rows.map((item) => <GlassCard key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0"><h3 className="font-semibold">{item.title}</h3><p className="text-sm opacity-70">{item.fileName ?? item.type ?? "Resource"} · {sizeLabel(item.fileSizeBytes)} · {new Date(item.createdAt).toLocaleDateString()}</p>{item.description && <p className="mt-1 text-sm opacity-70">{item.description}</p>}<span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${item.uploadComplete ? "bg-emerald-600/10 text-emerald-800" : "bg-amber-500/10 text-amber-800"}`}>{item.uploadComplete ? "Available for requests" : "Upload incomplete"}</span></div>
        <button type="button" className="btn-glass rounded-lg border border-red-500/30 px-3 py-2 text-sm font-semibold text-red-800" onClick={() => void remove(item)} disabled={deleting === item.id}>{deleting === item.id ? "Deleting…" : "Delete"}</button>
      </GlassCard>) : <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm opacity-65">No general library resources have been uploaded yet.</p>}
    </div>
  </section>;
}
