"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import { GlassButton, GlassInput } from "@/components/ui/glass";

type SchoolClass = { id: string; name: string };
type CreateResponse = { error?: string; path?: string; token?: string; assignment?: { id: string } };

export function AssignmentCreateForm({ classes }: { classes: SchoolClass[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const selected = values.get("file");
    const file = selected instanceof File && selected.size ? selected : null;
    if (file && file.size > 100 * 1024 * 1024) { setError("Assignment attachments must be 100 MB or smaller."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/academic/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        action: "create", classId: values.get("classId"), title: values.get("title"), description: values.get("description"),
        dueAt: values.get("dueAt") ? new Date(String(values.get("dueAt"))).toISOString() : undefined,
        maxScore: Number(values.get("maxScore")),
        ...(file ? { fileName: file.name, contentType: file.type, fileSizeBytes: file.size } : {}),
      }) });
      const data = await response.json() as CreateResponse;
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not create assignment.");
      if (file) {
        if (!data.path || !data.token || !data.assignment?.id) throw new Error("The assignment was created but its secure upload could not be started. Refresh before trying again.");
        const supabase = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://placeholder-project.supabase.co",
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "placeholder-anon-key-for-builds-only",
          { auth: { autoRefreshToken: false, persistSession: false } },
        );
        const { error: uploadError } = await supabase.storage.from("class-materials").uploadToSignedUrl(data.path, data.token, file, { contentType: file.type, upsert: false });
        if (uploadError) throw new Error(`Assignment was created, but the file did not upload: ${uploadError.message}. Refresh before creating a duplicate.`);
        const completeResponse = await fetch("/api/academic/assignments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "complete_upload", assignmentId: data.assignment.id }) });
        const completed = await completeResponse.json() as { error?: string };
        if (!completeResponse.ok) throw new Error(completed.error ?? "The file uploaded but could not be attached. Contact support before creating a duplicate.");
      }
      form.reset(); setMessage("Assignment published to the selected class."); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not reach the assignment service."); }
    finally { setBusy(false); }
  }

  return <form className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
    <GlassInput name="title" placeholder="Assignment title" maxLength={180} required />
    <select name="classId" defaultValue="" className="glass rounded-xl px-4 py-2.5" required><option value="">Select class</option>{classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}</select>
    <textarea name="description" placeholder="Instructions and requirements" className="glass min-h-24 rounded-xl px-4 py-3 text-sm md:col-span-2" maxLength={5000} />
    <label className="grid gap-1 text-sm md:col-span-2">Attach assignment file (optional)
      <input name="file" type="file" className="glass rounded-xl px-4 py-2.5 text-sm" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.wav,.ogg,.aac,.mp4,.webm,.mov" />
      <span className="text-xs opacity-65">Documents, images, audio, or video up to 100 MB. Students in the selected class can download it.</span>
    </label>
    <label className="grid gap-1 text-sm">Due date and time<GlassInput type="datetime-local" name="dueAt" /></label>
    <label className="grid gap-1 text-sm">Maximum score<GlassInput type="number" name="maxScore" min={1} max={1000} defaultValue={100} required /></label>
    <GlassButton type="submit" disabled={busy || !classes.length}>{busy ? "Publishing assignment…" : "Create assignment"}</GlassButton>
    {error && <p role="alert" className="text-sm text-red-700 md:col-span-2">{error}</p>}{message && <p role="status" className="text-sm text-emerald-700 md:col-span-2">{message}</p>}
    {!classes.length && <p className="text-sm opacity-65 md:col-span-2">Assign your account to a class before creating assignments.</p>}
  </form>;
}
