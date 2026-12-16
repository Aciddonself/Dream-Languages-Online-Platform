import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { classes, discussionRooms, enrolments, levels, roomMembers } from "@/db/schema";

const staffRoles = ["admin", "super_admin", "head_academics"];

/** Checks access and joins eligible users to open community rooms on first use. */
export async function ensureDiscussionAccess(userId: string, role: string, roomId: string) {
  const [room] = await db.select({ id: discussionRooms.id, title: discussionRooms.title, status: discussionRooms.status, visibility: discussionRooms.visibility, ownerId: discussionRooms.ownerId, departmentId: discussionRooms.departmentId, level: discussionRooms.level })
    .from(discussionRooms).where(eq(discussionRooms.id, roomId)).limit(1);
  if (!room || room.status !== "open") return { allowed: false, room: null };

  const [membership] = await db.select({ roomId: roomMembers.roomId }).from(roomMembers)
    .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId))).limit(1);
  let allowed = role === "admin" || role === "super_admin" || room.ownerId === userId || Boolean(membership);

  if (!allowed && room.visibility === "public") allowed = ["student", "teacher", "head_academics", "guest"].includes(role);
  if (!allowed && room.visibility === "department" && room.departmentId) {
    if (role === "student") {
      const assigned = await db.select({ levelName: levels.name }).from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id)).leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(enrolments.studentId, userId), eq(enrolments.status, "active"), eq(classes.departmentId, room.departmentId), isNull(classes.deletedAt)));
      allowed = assigned.some((item) => !room.level || item.levelName?.toLowerCase() === room.level.toLowerCase());
    } else if (role === "teacher") {
      const assigned = await db.select({ levelName: levels.name }).from(classes).leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(classes.teacherId, userId), eq(classes.departmentId, room.departmentId), isNull(classes.deletedAt)));
      allowed = assigned.some((item) => !room.level || item.levelName?.toLowerCase() === room.level.toLowerCase());
    } else {
      allowed = staffRoles.includes(role);
    }
  }

  if (allowed && !membership) await db.insert(roomMembers).values({ roomId, userId }).onConflictDoNothing();
  return { allowed, room };
}
