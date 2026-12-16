import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { enrolments, libraryRequests, materials } from "@/db/schema";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth";
import { CLASS_MATERIALS_BUCKET, cleanMaterialName, MATERIAL_TYPES } from "@/lib/class-material-storage";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";

export const runtime = "nodejs";
const readable = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "video/mp4", "video/webm"];

export async function GET(_request: Request, { params }: { params: Promise<{ materialId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  const { materialId } = await params;
  const [item] = await db.select({ id: materials.id, type: materials.type, storagePath: materials.storagePath, classId: materials.classId, fileName: materials.fileName, uploadComplete: materials.uploadComplete })
    .from(materials).where(eq(materials.id, materialId)).limit(1);
  if (!item || !item.uploadComplete || !item.type || !readable.includes(item.type)) return NextResponse.json({ error: "Library resource not found" }, { status: 404 });
  if (item.classId) {
    const [enrollment] = await db.select({ id: enrolments.id }).from(enrolments).where(and(
      eq(enrolments.studentId, user.id), eq(enrolments.classId, item.classId), eq(enrolments.status, "active"),
    )).limit(1);
    if (!enrollment) return NextResponse.json({ error: "This resource is not assigned to your class." }, { status: 403 });
    const financeAccess = await getStudentFinanceAccess(user.id);
    if (!financeAccess.canLearn) return NextResponse.json({ error: "Learning access is paused. Contact Finance or an administrator for help." }, { status: 403 });
  } else {
    const [approved] = await db.select({ id: libraryRequests.id }).from(libraryRequests).where(and(
      eq(libraryRequests.materialId, item.id), eq(libraryRequests.studentId, user.id), eq(libraryRequests.status, "approved"),
      or(isNull(libraryRequests.expiresAt), gt(libraryRequests.expiresAt, new Date())),
    )).limit(1);
    if (!approved) return NextResponse.json({ error: "Ask the school library for reading access first." }, { status: 403 });
  }
  // Serve through the authenticated portal as an inline view. Do not expose a
  // signed storage URL or the original storage path to the browser.
  const fileName = cleanMaterialName(item.fileName || item.storagePath?.split("/").pop() || `${item.id}${MATERIAL_TYPES[item.type] ?? ""}`).replace(/["\\]/g, "_");
  let content: BodyInit;
  if (item.storagePath) {
    const { data: file, error } = await createSupabaseAdminClient().storage.from(CLASS_MATERIALS_BUCKET).download(item.storagePath);
    if (error || !file) {
      console.error("Could not open approved library resource", error?.message ?? "file not found");
      return NextResponse.json({ error: "This library resource could not be opened. Please contact the school library." }, { status: 502 });
    }
    content = file.stream();
  } else {
    const extension = MATERIAL_TYPES[item.type];
    if (!extension) return NextResponse.json({ error: "This older library resource has no readable file." }, { status: 404 });
    try {
      content = new Uint8Array(await readFile(path.join(process.cwd(), "private_uploads", `${item.id}${extension}`)));
    } catch (error) {
      console.error("Could not open legacy library resource", error);
      return NextResponse.json({ error: "This older library resource is no longer stored on the server." }, { status: 404 });
    }
  }
  return new Response(content, { headers: {
    "Content-Type": item.type,
    "Content-Disposition": `inline; filename="${fileName}"`,
    "Cache-Control": "private, no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Accept-Ranges": "none",
  } });
}
