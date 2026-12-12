import { and, eq, gt, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { libraryRequests, materials } from "@/db/schema";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { CLASS_MATERIALS_BUCKET, cleanMaterialName } from "@/lib/class-material-storage";

export const runtime = "nodejs";
const readable = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "video/mp4", "video/webm"];

export async function GET(_request: Request, { params }: { params: Promise<{ materialId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  const { materialId } = await params;
  const [item] = await db.select({ id: materials.id, type: materials.type, storagePath: materials.storagePath, classId: materials.classId })
    .from(materials).where(eq(materials.id, materialId)).limit(1);
  if (!item || !item.storagePath || !item.type || !readable.includes(item.type)) return NextResponse.json({ error: "Library resource not found" }, { status: 404 });
  const now = new Date();
  const [approved] = await db.select({ id: libraryRequests.id, expiresAt: libraryRequests.expiresAt }).from(libraryRequests).where(and(
    eq(libraryRequests.materialId, item.id), eq(libraryRequests.studentId, user.id), eq(libraryRequests.status, "approved"),
    or(isNull(libraryRequests.expiresAt), gt(libraryRequests.expiresAt, now)),
  )).limit(1);
  if (!approved) return NextResponse.json({ error: "Ask the school library for reading access first." }, { status: 403 });
  const { data: file, error } = await createSupabaseAdminClient().storage.from(CLASS_MATERIALS_BUCKET).download(item.storagePath);
  if (error || !file) {
    console.error("Could not open approved library resource", error?.message ?? "file not found");
    return NextResponse.json({ error: "This library resource could not be opened. Please contact the school library." }, { status: 502 });
  }

  // Serve through the authenticated portal as an inline view. Do not expose a
  // signed storage URL or the original storage path to the browser.
  return new Response(file.stream(), { headers: {
    "Content-Type": item.type,
    "Content-Disposition": `inline; filename="${cleanMaterialName(item.storagePath.split("/").pop() ?? "library-resource")}"`,
    "Cache-Control": "private, no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Accept-Ranges": "none",
  } });
}
