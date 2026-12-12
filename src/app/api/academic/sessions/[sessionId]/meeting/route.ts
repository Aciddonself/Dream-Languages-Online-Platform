import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, timetableSessions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { isSupportedMeetingUrl } from "@/lib/meeting-links";
import { revalidatePath } from "next/cache";

const schema = z.object({ meetUrl: z.string().trim().url().refine(isSupportedMeetingUrl, "Use a supported Google Meet URL") });

export async function PATCH(request: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["teacher", "admin", "super_admin", "head_academics"].includes(actor.role)) return NextResponse.json({ error: "Academic scheduling access required" }, { status: 403 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { sessionId } = await params;
  const [session] = await db.select().from(timetableSessions).where(eq(timetableSessions.id, sessionId)).limit(1);
  if (!session) return NextResponse.json({ error: "Timetable entry not found" }, { status: 404 });
  if (session.deliveryMode !== "online") return NextResponse.json({ error: "A Meet link can only be attached to an online class." }, { status: 409 });
  if (session.liveStartedAt && !session.liveEndedAt) return NextResponse.json({ error: "End the live class before changing its meeting link." }, { status: 409 });
  if (actor.role === "teacher" && session.teacherId !== actor.id) return NextResponse.json({ error: "You can only attach a meeting link to your own assigned class." }, { status: 403 });
  const [updated] = await db.update(timetableSessions).set({ meetUrl: parsed.data.meetUrl }).where(eq(timetableSessions.id, session.id)).returning({ id: timetableSessions.id });
  await db.insert(auditLogs).values({ actorId: actor.id, action: "attach_class_meeting_link", entityType: "timetable_session", entityId: updated.id, before: { hasMeetUrl: Boolean(session.meetUrl) }, after: { hasMeetUrl: true, deliveryMode: session.deliveryMode } });
  revalidatePath("/teacher/timetable"); revalidatePath("/student/timetable"); revalidatePath("/admin/timetable"); revalidatePath("/hoc/timetable");
  return NextResponse.json({ ok: true, message: "Google Meet link attached to the online timetable entry." });
}