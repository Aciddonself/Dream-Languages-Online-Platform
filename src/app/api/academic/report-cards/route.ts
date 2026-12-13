import { NextResponse } from "next/server";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, departments, enrolments, exams, gradeScales, levels, results, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { calculateAttendanceSummary } from "@/lib/attendance";
import { gradeForLanguage } from "@/lib/language-assessments";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Sign in again to compute a report card." }, { status: 401 });
  if (!["teacher", "head_academics", "admin", "super_admin"].includes(actor.role)) {
    return NextResponse.json({ error: "Academic staff access required." }, { status: 403 });
  }

  const search = new URL(request.url).searchParams;
  const studentId = search.get("studentId");
  const classId = search.get("classId");
  if (!studentId || !classId) return NextResponse.json({ error: "Choose a class and student first." }, { status: 400 });

  try {
    const classFilters = [eq(classes.id, classId), isNull(classes.deletedAt)];
    if (actor.role === "teacher") classFilters.push(eq(classes.teacherId, actor.id));
    const [schoolClass] = await db.select({
      id: classes.id,
      name: classes.name,
      departmentName: departments.name,
      departmentCode: departments.code,
      levelName: levels.name,
    }).from(classes)
      .leftJoin(departments, eq(classes.departmentId, departments.id))
      .leftJoin(levels, eq(classes.levelId, levels.id))
      .where(and(...classFilters))
      .limit(1);
    if (!schoolClass) return NextResponse.json({ error: "That class is not assigned to your account." }, { status: 403 });

    const [student] = await db.select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      displayName: users.displayName,
      registrationNumber: users.registrationNumber,
    }).from(enrolments)
      .innerJoin(users, eq(enrolments.studentId, users.id))
      .where(and(
        eq(enrolments.studentId, studentId),
        eq(enrolments.classId, classId),
        eq(enrolments.status, "active"),
        eq(users.role, "student"),
        isNull(users.deletedAt),
        inArray(users.status, ["active", "registered"]),
      ))
      .limit(1);
    if (!student) return NextResponse.json({ error: "This student is not actively enrolled in the selected class." }, { status: 404 });

    const [assessmentRows, sessionRows, scales] = await Promise.all([
      db.select({
        title: exams.title,
        assessmentType: exams.assessmentType,
        score: results.score,
        listening: results.listening,
        speaking: results.speaking,
        writing: results.writing,
        reading: results.reading,
        translation: results.translation,
        grammar: results.grammar,
        grade: results.grade,
        comments: results.comments,
        publishedAt: results.publishedAt,
        startsAt: exams.startsAt,
      }).from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .where(and(
          eq(results.studentId, studentId),
          eq(results.classId, classId),
          eq(results.published, true),
        ))
        .orderBy(asc(exams.startsAt), asc(exams.title)),
      db.select({ id: timetableSessions.id, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
        .from(timetableSessions)
        .where(and(eq(timetableSessions.classId, classId), isNotNull(timetableSessions.liveEndedAt))),
      db.select({ minScore: gradeScales.minScore, maxScore: gradeScales.maxScore, grade: gradeScales.grade })
        .from(gradeScales)
        .orderBy(asc(gradeScales.minScore)),
    ]);

    const sessionIds = sessionRows.map((session) => session.id);
    const attendanceRows = sessionIds.length
      ? await db.select({
          sessionId: attendance.sessionId,
          studentId: attendance.studentId,
          status: attendance.status,
          checkInAt: attendance.checkInAt,
          checkOutAt: attendance.checkOutAt,
        }).from(attendance)
          .where(and(eq(attendance.studentId, studentId), inArray(attendance.sessionId, sessionIds)))
      : [];

    const scoredRows = assessmentRows.filter((row) => typeof row.score === "number");
    const average = scoredRows.length
      ? Math.round(scoredRows.reduce((total, row) => total + (row.score ?? 0), 0) / scoredRows.length)
      : null;
    const averageGrade = average === null
      ? null
      : schoolClass.departmentCode ? gradeForLanguage(schoolClass.departmentCode, average)
      : scales.find((scale) => average >= scale.minScore && average <= scale.maxScore)?.grade
        ?? (average >= 90 ? "A" : average >= 80 ? "B" : average >= 70 ? "C" : average >= 60 ? "D" : "F");
    const finalAssessment = [...assessmentRows].reverse().find((row) => row.assessmentType === "final_exam");
    const latestDate = assessmentRows
      .map((row) => row.publishedAt ?? row.startsAt)
      .filter((date): date is Date => date instanceof Date)
      .sort((a, b) => a.getTime() - b.getTime());
    const formatDate = (date: Date) => new Intl.DateTimeFormat("en-UG", {
      day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Kampala",
    }).format(date);
    const attendanceSummary = calculateAttendanceSummary(sessionRows, attendanceRows, studentId);

    return NextResponse.json({
      student: {
        id: student.id,
        name: [student.firstName, student.lastName].filter(Boolean).join(" ").trim() || student.displayName || "Student",
        registrationNumber: student.registrationNumber ?? "Pending assignment",
      },
      class: schoolClass,
      reportingPeriod: latestDate.length
        ? latestDate.length === 1 ? formatDate(latestDate[0]) : `${formatDate(latestDate[0])} to ${formatDate(latestDate.at(-1)!)}`
        : "No published results yet",
      assessments: assessmentRows.map((row) => ({
        title: row.title,
        type: row.assessmentType.replaceAll("_", " "),
        score: row.score,
        listening: row.listening,
        speaking: row.speaking,
        writing: row.writing,
        reading: row.reading,
        translation: row.translation,
        grammar: row.grammar,
        grade: row.grade,
        comments: row.comments,
      })),
      summary: {
        completedAssessments: assessmentRows.length,
        scoredAssessments: scoredRows.length,
        average,
        grade: averageGrade,
        attendance: attendanceSummary,
        completedClasses: attendanceSummary.total,
        finalExamScore: finalAssessment?.score ?? null,
      },
      computedAt: new Date().toISOString(),
      note: "Draft calculation from published marks. The official student report card is released only after an administrator or Head of Academics applies the school stamp.",
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Teacher report card calculation failed", error);
    return NextResponse.json({ error: "The report card could not be computed right now. Please retry, and contact the administrator if it continues." }, { status: 500 });
  }
}
