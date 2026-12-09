import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { assignments, classes, enrolments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createMaterialDownload } from "@/lib/class-material-storage";
import { getStudentFinanceAccess } from "@/lib/student-finance-access";

export async function GET(_request: Request, { params }: { params: Promise<{ assignmentId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { assignmentId } = await params;
  const [assignment] = await db.select({ id: assignments.id, classId: assignments.classId, teacherId: assignments.teacherId, storagePath: assignments.storagePath, fileName: assignments.fileName, fileType: assignments.fileType, uploadComplete: assignments.uploadComplete })
    .from(assignments).where(eq(assignments.id, assignmentId)).limit(1);
  if (!assignment?.classId || !assignment.storagePath || !assignment.uploadComplete) return NextResponse.json({ error: "Assignment file not found" }, { status: 404 });

  if (actor.role === "student") {
    const finance = await getStudentFinanceAccess(actor.id);
    if (!finance.canLearn) return NextResponse.json({ error: "Assignment access is currently unavailable for this account" }, { status: 403 });
    const [enrollment] = await db.select({ id: enrolments.id }).from(enrolments).where(and(eq(enrolments.studentId, actor.id), eq(enrolments.classId, assignment.classId), eq(enrolments.status, "active"))).limit(1);
    if (!enrollment) return NextResponse.json({ error: "You are not enrolled in this assignment class" }, { status: 403 });
  } else if (actor.role === "teacher") {
    if (assignment.teacherId !== actor.id) return NextResponse.json({ error: "You cannot access this assignment file" }, { status: 403 });
    const [schoolClass] = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, assignment.classId), eq(classes.teacherId, actor.id))).limit(1);
    if (!schoolClass) return NextResponse.json({ error: "The assignment is outside your assigned class" }, { status: 403 });
  } else if (!["head_academics", "super_admin", "admin"].includes(actor.role)) {
    return NextResponse.json({ error: "Academic portal access required" }, { status: 403 });
  }

  try {
    const signedUrl = await createMaterialDownload(assignment.storagePath, assignment.fileName ?? undefined);
    return NextResponse.redirect(signedUrl, { headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    console.error("Could not prepare assignment download:", { assignmentId, error });
    return NextResponse.json({ error: "This assignment attachment could not be downloaded. Ask the teacher to upload it again." }, { status: 502 });
  }
}
