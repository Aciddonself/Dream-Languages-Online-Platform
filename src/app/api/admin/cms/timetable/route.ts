import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLogs, websiteTimetableEntries } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { revalidatePath } from "next/cache";

export const runtime = "nodejs";

const entryFields = z.object({
  title: z.string().trim().min(1).max(180),
  description: z.string().trim().max(4000).optional().nullable(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  location: z.string().trim().max(200).optional().nullable(),
  deliveryMode: z.enum(["physical", "online"]),
  status: z.enum(["draft", "published", "unpublished", "archived"]),
}).strict();
const entrySchema = entryFields.refine((entry) => entry.endsAt > entry.startsAt, { message: "End time must be after start time.", path: ["endsAt"] });

async function authorized() {
  const actor = await getCurrentUser();
  if (!actor) return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  if (!["super_admin", "admin"].includes(actor.role)) return { response: NextResponse.json({ error: "Website content management access required" }, { status: 403 }) };
  return { actor };
}

function refreshWebsite() {
  revalidatePath("/timetable");
  revalidatePath("/admin/cms");
}

export async function POST(request: Request) {
  const auth = await authorized();
  if ("response" in auth) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = entrySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { actor } = auth;
  const values = parsed.data;
  try {
    const [entry] = await db.insert(websiteTimetableEntries).values({
      ...values,
      createdBy: actor.id,
      updatedBy: actor.id,
      publishedAt: values.status === "published" ? new Date() : null,
    }).returning();
    await db.insert(auditLogs).values({ actorId: actor.id, action: "create_website_timetable_entry", entityType: "website_timetable_entry", entityId: entry.id, after: values });
    refreshWebsite();
    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    console.error("Could not create website timetable entry", error);
    return NextResponse.json({ error: "Could not save the website timetable entry." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await authorized();
  if ("response" in auth) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = z.object({ id: z.string().uuid(), ...entryFields.shape }).strict().refine((entry) => entry.endsAt > entry.startsAt, { message: "End time must be after start time.", path: ["endsAt"] }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { id, ...values } = parsed.data;
  try {
    const [before] = await db.select().from(websiteTimetableEntries).where(eq(websiteTimetableEntries.id, id)).limit(1);
    if (!before) return NextResponse.json({ error: "Website timetable entry not found." }, { status: 404 });
    const [entry] = await db.update(websiteTimetableEntries).set({
      ...values,
      updatedBy: auth.actor.id,
      updatedAt: new Date(),
      publishedAt: values.status === "published" ? before.publishedAt ?? new Date() : null,
    }).where(eq(websiteTimetableEntries.id, id)).returning();
    await db.insert(auditLogs).values({ actorId: auth.actor.id, action: "update_website_timetable_entry", entityType: "website_timetable_entry", entityId: id, before, after: values });
    refreshWebsite();
    return NextResponse.json({ entry });
  } catch (error) {
    console.error("Could not update website timetable entry", error);
    return NextResponse.json({ error: "Could not update the website timetable entry." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await authorized();
  if ("response" in auth) return auth.response;
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = z.object({ id: z.string().uuid() }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Choose a valid public timetable entry." }, { status: 400 });
  try {
    const [before] = await db.select().from(websiteTimetableEntries).where(eq(websiteTimetableEntries.id, parsed.data.id)).limit(1);
    if (!before) return NextResponse.json({ error: "Website timetable entry not found." }, { status: 404 });
    await db.insert(auditLogs).values({ actorId: auth.actor.id, action: "delete_website_timetable_entry", entityType: "website_timetable_entry", entityId: before.id, before, after: { deleted: true } });
    await db.delete(websiteTimetableEntries).where(eq(websiteTimetableEntries.id, before.id));
    refreshWebsite();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Could not delete website timetable entry", error);
    return NextResponse.json({ error: "Could not delete the website timetable entry." }, { status: 500 });
  }
}
