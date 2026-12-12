import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, classes, departments, libraryRequests, materials, notifications, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const staffRoles = ["admin", "super_admin", "head_academics", "finance"] as const;
const reviewSchema = z.object({ requestId: z.string().uuid(), decision: z.enum(["approved", "rejected"]) }).strict();

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!staffRoles.includes(actor.role as (typeof staffRoles)[number])) return NextResponse.json({ error: "Staff access required" }, { status: 403 });
  const rows = await db.select({ id: libraryRequests.id, status: libraryRequests.status, requestedAt: libraryRequests.requestedAt, expiresAt: libraryRequests.expiresAt, materialId: materials.id, title: materials.title, className: classes.name, department: departments.name, studentId: users.id, studentName: users.displayName, firstName: users.firstName, lastName: users.lastName, registrationNumber: users.registrationNumber })
    .from(libraryRequests).innerJoin(materials, eq(libraryRequests.materialId, materials.id)).leftJoin(classes, eq(materials.classId, classes.id)).leftJoin(departments, eq(classes.departmentId, departments.id)).innerJoin(users, eq(libraryRequests.studentId, users.id))
    .orderBy(desc(libraryRequests.requestedAt)).limit(500);
  return NextResponse.json({ requests: rows });
}

export async function PATCH(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!staffRoles.includes(actor.role as (typeof staffRoles)[number])) return NextResponse.json({ error: "Staff access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a borrow request and an approval decision." }, { status: 400 });
  const [row] = await db.select({ request: libraryRequests, title: materials.title }).from(libraryRequests).innerJoin(materials, eq(libraryRequests.materialId, materials.id)).where(eq(libraryRequests.id, parsed.data.requestId)).limit(1);
  if (!row) return NextResponse.json({ error: "Borrow request not found." }, { status: 404 });
  if (row.request.status !== "pending") return NextResponse.json({ error: "This borrow request was already reviewed." }, { status: 409 });
  const reviewedAt = new Date();
  const expiresAt = parsed.data.decision === "approved" ? new Date(reviewedAt.getTime() + 30 * 24 * 60 * 60 * 1000) : null;
  await db.transaction(async (tx) => {
    await tx.update(libraryRequests).set({ status: parsed.data.decision, reviewedBy: actor.id, reviewedAt, expiresAt }).where(and(eq(libraryRequests.id, row.request.id), eq(libraryRequests.status, "pending")));
    await tx.insert(notifications).values({ userId: row.request.studentId, title: parsed.data.decision === "approved" ? "Library access approved" : "Library request not approved", body: parsed.data.decision === "approved" ? `You can now read “${row.title}” in your library for 30 days. Downloads are disabled.` : `Your request to read “${row.title}” was not approved. Contact the school library for details.` });
    await tx.insert(auditLogs).values({ actorId: actor.id, action: `library_request_${parsed.data.decision}`, entityType: "library_request", entityId: row.request.id, before: { status: row.request.status }, after: { status: parsed.data.decision, expiresAt } });
  });
  return NextResponse.json({ ok: true, message: parsed.data.decision === "approved" ? "Reading access approved for 30 days." : "Borrow request declined." });
}
