import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { TeacherReportCardComputer } from "@/components/teacher-report-card-computer";
import { db } from "@/db";
import { classes, enrolments, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function TeacherReportCardsPage() {
  const teacher = await requireRole(["teacher"]);
  const rows = await db.select({
    id: users.id,
    firstName: users.firstName,
    lastName: users.lastName,
    displayName: users.displayName,
    registrationNumber: users.registrationNumber,
    classId: classes.id,
    className: classes.name,
  }).from(enrolments)
    .innerJoin(classes, eq(enrolments.classId, classes.id))
    .innerJoin(users, eq(enrolments.studentId, users.id))
    .where(and(
      eq(classes.teacherId, teacher.id),
      eq(enrolments.status, "active"),
      eq(users.role, "student"),
      inArray(users.status, ["active", "registered"]),
      isNull(users.deletedAt),
      isNull(classes.deletedAt),
    ))
    .orderBy(asc(classes.name), asc(users.firstName), asc(users.lastName));

  const students = rows.map((row) => ({
    id: row.id,
    name: [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || row.displayName || "Student",
    registrationNumber: row.registrationNumber ?? "Registration number pending",
    classId: row.classId,
    className: row.className,
  }));

  return (
    <PortalShell title="Report Cards" nav={[]}>
      <h1 className="display-font mb-2 text-3xl font-bold">Compute report cards</h1>
      <p className="mb-5 max-w-4xl text-sm opacity-70">Choose a class and an enrolled student to calculate the current assessment average, grade, attendance, and final exam score. The preview is a draft. Admin or the Head of Academics applies the official stamp before the report card is released to the student.</p>
      {students.length ? <TeacherReportCardComputer students={students} /> : (
        <GlassCard className="p-5 text-sm opacity-75">No active students are assigned to your classes yet. Ask the administrator to assign your class and students first.</GlassCard>
      )}
    </PortalShell>
  );
}
