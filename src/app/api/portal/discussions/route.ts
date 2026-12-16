import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { classes, discussionRooms, departments, enrolments, levels, roomMembers, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const createSchema = z.object({
  classId: z.string().uuid().optional().or(z.literal("")),
  departmentId: z.string().uuid().optional().or(z.literal("")),
  level: z.string().trim().max(16).optional().or(z.literal("")),
  scope: z.enum(["class", "open", "department"]).default("class"),
  title: z.string().trim().min(1).max(120),
  topic: z.string().trim().max(500).optional(),
  meetUrl: z.string().url().refine((value) => { const url = new URL(value); return url.protocol === "https:" && url.hostname === "meet.google.com"; }, "Use a secure Google Meet URL.").optional().or(z.literal("")),
  startsAt: z.coerce.date().optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const fields = { id: discussionRooms.id, title: discussionRooms.title, topic: discussionRooms.topic, classId: discussionRooms.classId, className: classes.name, departmentId: discussionRooms.departmentId, level: discussionRooms.level, visibility: discussionRooms.visibility, createdAt: discussionRooms.createdAt, meetUrl: discussionRooms.meetUrl, startsAt: discussionRooms.startsAt };
  const memberships = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(eq(roomMembers.userId, user.id));
  const memberIds = new Set(memberships.map((item) => item.roomId));
  const activeClasses = user.role === "student"
    ? await db.select({ departmentId: classes.departmentId, levelName: levels.name }).from(enrolments).innerJoin(classes, eq(enrolments.classId, classes.id)).leftJoin(levels, eq(classes.levelId, levels.id)).where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active"), isNull(classes.deletedAt)))
    : user.role === "teacher"
      ? await db.select({ departmentId: classes.departmentId, levelName: levels.name }).from(classes).leftJoin(levels, eq(classes.levelId, levels.id)).where(and(eq(classes.teacherId, user.id), isNull(classes.deletedAt)))
      : [];
  const deptIds = new Set(activeClasses.map((item) => item.departmentId).filter((id): id is string => Boolean(id)));
  const staff = ["admin", "super_admin", "head_academics"].includes(user.role);
  const records = await db.select(fields).from(discussionRooms).leftJoin(classes, eq(discussionRooms.classId, classes.id)).where(eq(discussionRooms.status, "open"));
  const visible = records.filter((room) => {
    if (staff || memberIds.has(room.id)) return true;
    if (user.role === "guest") return room.visibility === "public";
    if (room.visibility === "public") return ["student", "teacher", "head_academics"].includes(user.role);
    if (room.visibility === "department" && room.departmentId && deptIds.has(room.departmentId)) return !room.level || activeClasses.some((item) => item.departmentId === room.departmentId && item.levelName?.toLowerCase() === room.level?.toLowerCase());
    return false;
  });
  return NextResponse.json({ rooms: visible.map((room) => ({ ...room, startsAt: room.startsAt?.toISOString() ?? null })) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["teacher", "head_academics", "super_admin", "admin", "guest"].includes(user.role)) {
    return NextResponse.json({ error: "Teacher or Head of Academics access required" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const guest = user.role === "guest";
  const scope = guest ? "open" : parsed.data.scope;
  const staff = ["admin", "super_admin", "head_academics"].includes(user.role);
  if (scope === "class" && !parsed.data.classId) return NextResponse.json({ error: "Select a class for a class discussion." }, { status: 400 });
  if (guest && parsed.data.classId) return NextResponse.json({ error: "Community users cannot create class discussions." }, { status: 403 });
  if (scope !== "class" && !staff && user.role !== "teacher" && !guest) return NextResponse.json({ error: "You are not allowed to create this community." }, { status: 403 });
  const [schoolClass] = parsed.data.classId ? await db.select().from(classes).where(eq(classes.id, parsed.data.classId)).limit(1) : [];
  if (scope === "class" && (!schoolClass || schoolClass.deletedAt)) return NextResponse.json({ error: "Active class not found" }, { status: 404 });
  if (scope === "class" && user.role === "teacher" && schoolClass?.teacherId !== user.id) {
    return NextResponse.json({ error: "You can only organize discussions for your assigned classes" }, { status: 403 });
  }
  const departmentId = scope === "class" ? schoolClass?.departmentId ?? null : parsed.data.departmentId ?? null;
  if (scope === "department") {
    if (!departmentId) return NextResponse.json({ error: "Select a department for a department community." }, { status: 400 });
    const [department] = await db.select({ id: departments.id }).from(departments).where(and(eq(departments.id, departmentId), eq(departments.isLanguage, true), isNull(departments.deletedAt))).limit(1);
    if (!department) return NextResponse.json({ error: "Department not found." }, { status: 404 });
    if (user.role === "teacher") {
      const [assigned] = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.teacherId, user.id), eq(classes.departmentId, departmentId), isNull(classes.deletedAt))).limit(1);
      if (!assigned) return NextResponse.json({ error: "Teachers can create communities only for their assigned departments." }, { status: 403 });
    }
  }
  const levelName = parsed.data.level || null;
  if (scope === "department" && levelName) {
    const [level] = await db.select({ id: levels.id }).from(levels).where(and(eq(levels.name, levelName), eq(levels.departmentId, departmentId))).limit(1);
    if (!level) return NextResponse.json({ error: "Choose a level within the selected department." }, { status: 400 });
  }
  const [room] = await db.transaction(async (tx) => {
    const [created] = await tx.insert(discussionRooms).values({
      title: parsed.data.title,
      topic: parsed.data.topic || null,
      visibility: scope === "class" ? "class" : scope === "department" ? "department" : "public",
      classId: scope === "class" ? schoolClass?.id ?? null : null,
      departmentId,
      level: scope === "department" ? levelName : null,
      ownerId: user.id,
      meetUrl: parsed.data.meetUrl || null,
      startsAt: parsed.data.startsAt ?? null,
      status: "open",
    }).returning({ id: discussionRooms.id });
    const roster = schoolClass ? await tx.select({ id: enrolments.studentId }).from(enrolments)
      .where(and(eq(enrolments.classId, schoolClass.id), eq(enrolments.status, "active"))) : [];
    const academicLeads = await tx.select({ id: users.id }).from(users).where(eq(users.role, "head_academics"));
    const memberIds = new Set([
      user.id,
      schoolClass?.teacherId,
      ...roster.map((member) => member.id),
      ...academicLeads.map((lead) => lead.id),
    ].filter((id): id is string => Boolean(id)));
    await tx.insert(roomMembers).values([...memberIds].map((userId) => ({ roomId: created.id, userId }))).onConflictDoNothing();
    return [created];
  });
  return NextResponse.json({ ok: true, room }, { status: 201 });
}
