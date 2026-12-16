import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, materials } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { classMaterialExists, createMaterialUpload, MATERIAL_TYPES, removeClassMaterial } from "@/lib/class-material-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 250 * 1024 * 1024;
const readableTypes = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "video/mp4", "video/webm"];
const createSchema = z.object({
  action: z.literal("create_upload"),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  fileName: z.string().trim().min(1).max(180),
  contentType: z.string().min(3).max(128),
  fileSizeBytes: z.number().int().positive().max(MAX_BYTES),
}).strict();
const completeSchema = z.object({ action: z.literal("complete_upload"), materialId: z.string().uuid() }).strict();

async function getLibraryAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  if (!["admin", "super_admin", "head_academics"].includes(user.role)) {
    return { error: NextResponse.json({ error: "Administrator or Head of Academics access required" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const auth = await getLibraryAdmin();
  if (auth.error) return auth.error;
  const rows = await db.select({
    id: materials.id, title: materials.title, description: materials.description, type: materials.type,
    fileName: materials.fileName, fileSizeBytes: materials.fileSizeBytes, uploadComplete: materials.uploadComplete,
    createdAt: materials.createdAt,
  }).from(materials).where(isNull(materials.classId)).orderBy(desc(materials.createdAt)).limit(250);
  return NextResponse.json({ materials: rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const auth = await getLibraryAdmin();
  if (auth.error) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || !("action" in body)) return NextResponse.json({ error: "Choose an upload action" }, { status: 400 });

  if ((body as { action?: string }).action === "complete_upload") {
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const [item] = await db.select().from(materials).where(and(
      eq(materials.id, parsed.data.materialId), eq(materials.teacherId, auth.user.id), isNull(materials.classId),
    )).limit(1);
    if (!item?.storagePath) return NextResponse.json({ error: "Library upload record not found" }, { status: 404 });
    if (item.uploadComplete) return NextResponse.json({ ok: true });
    if (!(await classMaterialExists(item.storagePath))) return NextResponse.json({ error: "The file upload is incomplete. Please upload it again." }, { status: 409 });
    await db.update(materials).set({ uploadComplete: true }).where(eq(materials.id, item.id));
    await db.insert(auditLogs).values({ actorId: auth.user.id, action: "publish_library_material", entityType: "material", entityId: item.id, after: { title: item.title, type: item.type } });
    return NextResponse.json({ ok: true });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  const extension = MATERIAL_TYPES[input.contentType];
  if (!extension || !readableTypes.includes(input.contentType)) return NextResponse.json({ error: "Library supports readable PDF, audio, and video files." }, { status: 415 });
  if (!input.fileName.toLowerCase().endsWith(extension)) return NextResponse.json({ error: "The file extension does not match its selected format." }, { status: 415 });

  const id = randomUUID();
  const storagePath = `${auth.user.id}/${id}${extension}`;
  try {
    const upload = await createMaterialUpload(storagePath);
    await db.insert(materials).values({
      id, classId: null, teacherId: auth.user.id, title: input.title,
      description: input.description || null, fileUrl: `/api/portal/library/${id}`,
      type: input.contentType, storagePath, fileName: input.fileName,
      fileSizeBytes: input.fileSizeBytes, uploadComplete: false,
    });
    return NextResponse.json({ ok: true, materialId: id, path: upload.path, token: upload.token }, { status: 201 });
  } catch (error) {
    console.error("Could not prepare library material upload", error);
    return NextResponse.json({ error: "Could not prepare this upload. Check private class-materials storage and try again." }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  const auth = await getLibraryAdmin();
  if (auth.error) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = z.object({ materialId: z.string().uuid() }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid library resource." }, { status: 400 });
  const [item] = await db.select().from(materials).where(and(eq(materials.id, parsed.data.materialId), isNull(materials.classId))).limit(1);
  if (!item) return NextResponse.json({ error: "Library resource not found." }, { status: 404 });
  try {
    if (item.storagePath) await removeClassMaterial(item.storagePath);
    await db.insert(auditLogs).values({ actorId: auth.user.id, action: "delete_library_material", entityType: "material", entityId: item.id, before: { title: item.title, type: item.type }, after: { deleted: true } });
    await db.delete(materials).where(eq(materials.id, item.id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Could not delete library resource", error);
    return NextResponse.json({ error: "Could not delete this library resource." }, { status: 502 });
  }
}
