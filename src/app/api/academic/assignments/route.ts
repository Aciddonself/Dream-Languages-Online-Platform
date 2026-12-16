import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assignments, auditLogs, classes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { CLASS_MATERIALS_BUCKET, cleanMaterialName, createMaterialUpload, classMaterialExists } from "@/lib/class-material-storage";

export const runtime = "nodejs";
const MAX_ASSIGNMENT_FILE_BYTES = 100 * 1024 * 1024;
const supportedTypes: Record<string, string> = {
  "application/pdf": ".pdf", "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt", "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "text/plain": ".txt", "text/csv": ".csv", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
  "audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/wav": ".wav", "audio/ogg": ".ogg", "audio/aac": ".aac",
  "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
};
const createSchema = z.object({
  action: z.literal("create"), classId: z.string().uuid(), title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(5000).optional(), dueAt: z.coerce.date().optional(),
  maxScore: z.number().int().min(1).max(1000).default(100),
  fileName: z.string().trim().min(1).max(180).optional(), contentType: z.string().min(3).max(128).optional(), fileSizeBytes: z.number().int().positive().max(MAX_ASSIGNMENT_FILE_BYTES).optional(),
}).strict();
const completeSchema = z.object({ action: z.literal("complete_upload"), assignmentId: z.string().uuid() }).strict();

export async function POST(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["teacher", "head_academics", "super_admin", "admin"].includes(actor.role)) return NextResponse.json({ error: "Academic staff access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  if (body && typeof body === "object" && "action" in body && body.action === "complete_upload") {
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const [assignment] = await db.select().from(assignments).where(and(eq(assignments.id, parsed.data.assignmentId), eq(assignments.teacherId, actor.id))).limit(1);
    if (!assignment?.storagePath) return NextResponse.json({ error: "Assignment upload was not found" }, { status: 404 });
    if (!(await classMaterialExists(assignment.storagePath))) return NextResponse.json({ error: "The uploaded file was not found in secure storage. Please upload it again." }, { status: 409 });
    await db.update(assignments).set({ uploadComplete: true }).where(eq(assignments.id, assignment.id));
    return NextResponse.json({ ok: true });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  if (Boolean(input.fileName) !== Boolean(input.contentType) || Boolean(input.fileName) !== Boolean(input.fileSizeBytes)) {
    return NextResponse.json({ error: "Provide the file name, type, and size together" }, { status: 400 });
  }
  if (input.dueAt && input.dueAt <= new Date()) return NextResponse.json({ error: "Choose a deadline in the future" }, { status: 400 });
  const [schoolClass] = await db.select({ id: classes.id, name: classes.name, teacherId: classes.teacherId })
    .from(classes).where(and(eq(classes.id, input.classId), isNull(classes.deletedAt))).limit(1);
  if (!schoolClass) return NextResponse.json({ error: "Active class not found" }, { status: 404 });
  if (actor.role === "teacher" && schoolClass.teacherId !== actor.id) return NextResponse.json({ error: "You can only set assignments for your own classes" }, { status: 403 });

  let fileType: string | null = null;
  let fileName: string | null = null;
  let storagePath: string | null = null;
  if (input.fileName && input.contentType) {
    const extension = supportedTypes[input.contentType];
    if (!extension) return NextResponse.json({ error: "Use a supported document, image, audio, or video file" }, { status: 415 });
    if (!input.fileName.toLowerCase().endsWith(extension)) return NextResponse.json({ error: "The file extension does not match its selected format" }, { status: 415 });
    fileType = input.contentType;
    fileName = cleanMaterialName(input.fileName);
    storagePath = `assignments/${actor.id}/${randomUUID()}${extension}`;
  }

  let upload: Awaited<ReturnType<typeof createMaterialUpload>> | null = null;
  try {
    upload = storagePath ? await createMaterialUpload(storagePath) : null;
  } catch (error) {
    console.error("Could not prepare assignment attachment upload:", error);
    return NextResponse.json({ error: "Secure assignment file storage is unavailable. Check the class-materials Supabase bucket and try again." }, { status: 502 });
  }
  const [assignment] = await db.insert(assignments).values({
    classId: schoolClass.id, teacherId: actor.id, title: input.title, description: input.description || null,
    dueAt: input.dueAt ?? null, maxScore: input.maxScore, storagePath, fileName, fileType,
    fileSizeBytes: input.fileSizeBytes ?? null, uploadComplete: !storagePath,
  }).returning({ id: assignments.id, title: assignments.title, dueAt: assignments.dueAt });
  await db.insert(auditLogs).values({ actorId: actor.id, action: "create_assignment", entityType: "assignment", entityId: assignment.id,
    after: { classId: schoolClass.id, title: assignment.title, dueAt: assignment.dueAt, maxScore: input.maxScore, attachedFile: Boolean(storagePath) } });
  return NextResponse.json({ ok: true, assignment, ...(upload ? { path: upload.path, token: upload.token, bucket: CLASS_MATERIALS_BUCKET } : {}) }, { status: 201 });
}
