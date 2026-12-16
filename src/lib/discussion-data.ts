import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { classes, departments, discussionRooms, enrolments, levels, roomMembers } from "@/db/schema";

export async function getDiscussionHubData(userId: string, role: string) {
  const canCreate = ["teacher", "head_academics", "super_admin", "admin"].includes(role);
  const schoolClasses = canCreate
    ? await db.select({ id: classes.id, name: classes.name, departmentId: classes.departmentId }).from(classes)
        .where(role === "teacher" ? and(eq(classes.teacherId, userId), isNull(classes.deletedAt)) : isNull(classes.deletedAt))
        .orderBy(classes.name)
    : [];
  const assignedLanguageIds: string[] = Array.from(new Set<string>(schoolClasses.map((item) => item.departmentId).filter((id): id is string => Boolean(id))));
  const languageConditions = [eq(departments.isLanguage, true), isNull(departments.deletedAt)];
  if (role === "teacher") languageConditions.push(inArray(departments.id, assignedLanguageIds.length ? assignedLanguageIds : ["00000000-0000-0000-0000-000000000000"]));
  const languages = canCreate
    ? await db.select({ id: departments.id, name: departments.name }).from(departments)
        .where(and(...languageConditions)).orderBy(departments.name)
    : [];
  const allLevels = canCreate && languages.length
    ? await db.select({ id: levels.id, code: levels.code, name: levels.name, departmentId: levels.departmentId })
        .from(levels).where(inArray(levels.departmentId, languages.map((item) => item.id))).orderBy(levels.order)
    : [];

  const membershipRows = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(eq(roomMembers.userId, userId));
  const memberRoomIds = new Set(membershipRows.map((item) => item.roomId));
  const activeClasses = role === "student"
    ? await db.select({ id: classes.id, departmentId: classes.departmentId, levelName: levels.name }).from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id)).leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(enrolments.studentId, userId), eq(enrolments.status, "active"), isNull(classes.deletedAt)))
    : role === "teacher"
      ? await db.select({ id: classes.id, departmentId: classes.departmentId, levelName: levels.name }).from(classes)
          .leftJoin(levels, eq(classes.levelId, levels.id)).where(and(eq(classes.teacherId, userId), isNull(classes.deletedAt)))
      : [];
  const departmentIds = new Set(activeClasses.map((item) => item.departmentId).filter((id): id is string => Boolean(id)));
  const admin = ["super_admin", "admin", "head_academics"].includes(role);
  const fields = {
    id: discussionRooms.id,
    title: discussionRooms.title,
    topic: discussionRooms.topic,
    classId: discussionRooms.classId,
    className: classes.name,
    departmentId: discussionRooms.departmentId,
    departmentName: departments.name,
    level: discussionRooms.level,
    visibility: discussionRooms.visibility,
    createdAt: discussionRooms.createdAt,
    meetUrl: discussionRooms.meetUrl,
    startsAt: discussionRooms.startsAt,
  };
  const allRooms = await db.select(fields).from(discussionRooms)
    .leftJoin(classes, eq(discussionRooms.classId, classes.id))
    .leftJoin(departments, eq(discussionRooms.departmentId, departments.id))
    .where(eq(discussionRooms.status, "open"));
  const rooms = allRooms.filter((room) => {
    if (admin || memberRoomIds.has(room.id)) return true;
    if (role === "guest") return room.visibility === "public";
    if (room.visibility === "public") return ["student", "teacher", "head_academics"].includes(role);
    if (room.visibility === "department" && room.departmentId && departmentIds.has(room.departmentId)) {
      return !room.level || activeClasses.some((item) => item.departmentId === room.departmentId && item.levelName?.toLocaleLowerCase() === room.level?.toLocaleLowerCase());
    }
    return false;
  });

  return {
    classes: schoolClasses,
    languages,
    levels: allLevels,
    rooms: rooms.map((room) => ({ ...room, createdAt: room.createdAt.toISOString(), startsAt: room.startsAt?.toISOString() ?? null })),
    canCreate: canCreate || role === "guest",
    communityMode: role === "guest",
  };
}
