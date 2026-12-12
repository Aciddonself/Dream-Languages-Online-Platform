import { and, desc, eq, inArray, isNull, notInArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { classes, departments, enrolments, libraryRequests, levels, materials } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const schema = z.object({ materialId: z.string().uuid() }).strict();
const READABLE_TYPES = ["application/pdf", "audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "video/mp4", "video/webm"];

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  try {
  const enrolled = await db.select({ classId: enrolments.classId }).from(enrolments).where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active")));
  const enrolledClassIds = enrolled.map((row) => row.classId).filter((id): id is string => Boolean(id));
  const [items, requests] = await Promise.all([
    enrolledClassIds.length
      ? db.select({ id: materials.id, title: materials.title, description: materials.description, type: materials.type, createdAt: materials.createdAt, className: classes.name, departmentName: departments.name, levelName: levels.name })
          .from(materials).leftJoin(classes, eq(materials.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).leftJoin(levels, eq(classes.levelId, levels.id))
          .where(and(eq(materials.uploadComplete, true), inArray(materials.type, READABLE_TYPES), or(isNull(materials.classId), notInArray(materials.classId, enrolledClassIds)))).orderBy(desc(materials.createdAt)).limit(250)
      : db.select({ id: materials.id, title: materials.title, description: materials.description, type: materials.type, createdAt: materials.createdAt, className: classes.name, departmentName: departments.name, levelName: levels.name })
          .from(materials).leftJoin(classes, eq(materials.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).leftJoin(levels, eq(classes.levelId, levels.id))
          .where(and(eq(materials.uploadComplete, true), inArray(materials.type, READABLE_TYPES))).orderBy(desc(materials.createdAt)).limit(250),
    db.select({ id: libraryRequests.id, materialId: libraryRequests.materialId, status: libraryRequests.status, requestedAt: libraryRequests.requestedAt, expiresAt: libraryRequests.expiresAt })
      .from(libraryRequests).where(eq(libraryRequests.studentId, user.id)).orderBy(desc(libraryRequests.requestedAt)).limit(500),
  ]);
  return NextResponse.json({ items, requests });
  } catch (error) {
    console.error("Could not load student library", error);
    return NextResponse.json({ error: "The library could not be loaded. Refresh and try again, or contact DLA support if it continues." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid library resource." }, { status: 400 });
  try {
  const [item] = await db.select({ id: materials.id, classId: materials.classId }).from(materials).where(and(eq(materials.id, parsed.data.materialId), eq(materials.uploadComplete, true), inArray(materials.type, READABLE_TYPES))).limit(1);
  if (!item) return NextResponse.json({ error: "This item is not available for library reading." }, { status: 404 });
  const [alreadyEnrolled] = item.classId ? await db.select({ id: enrolments.id }).from(enrolments).where(and(eq(enrolments.studentId, user.id), eq(enrolments.classId, item.classId), eq(enrolments.status, "active"))).limit(1) : [];
  if (alreadyEnrolled) return NextResponse.json({ error: "This is a resource for your assigned class. Open it from Class Materials." }, { status: 409 });
  const [existing] = await db.select({ id: libraryRequests.id, status: libraryRequests.status, expiresAt: libraryRequests.expiresAt })
    .from(libraryRequests).where(and(eq(libraryRequests.studentId, user.id), eq(libraryRequests.materialId, item.id))).orderBy(desc(libraryRequests.requestedAt)).limit(1);
  if (existing?.status === "pending") return NextResponse.json({ error: "Your request is already waiting for staff approval." }, { status: 409 });
  if (existing?.status === "approved" && existing.expiresAt && existing.expiresAt > new Date()) return NextResponse.json({ error: "You already have active reading access for this resource." }, { status: 409 });
  const [created] = await db.insert(libraryRequests).values({ studentId: user.id, materialId: item.id }).returning({ id: libraryRequests.id });
  return NextResponse.json({ ok: true, requestId: created.id, message: "Borrow request sent to the school library." }, { status: 201 });
  } catch (error) {
    console.error("Could not submit library request", error);
    return NextResponse.json({ error: "The borrow request could not be saved. Refresh and try again." }, { status: 500 });
  }
}
