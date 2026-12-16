import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { attendance, auditLogs, classes, departments, enrolments, exams, levels, results, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { calculateAttendanceSummary } from "@/lib/attendance";
import { createReportCardPdf, REPORT_CARD_TEMPLATE_VERSION } from "@/lib/report-card-pdf";
import { readDlaLogoJpeg, readReportCardLogoJpeg, readReportCardWatermarkPng } from "@/lib/pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(request: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin"].includes(actor.role)) return NextResponse.json({ error: "Only an administrator can withdraw a published report card" }, { status: 403 });
  const { studentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studentId)) return NextResponse.json({ error: "Invalid student ID" }, { status: 400 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 }); }
  const reason = typeof (body as { reason?: unknown })?.reason === "string" ? (body as { reason: string }).reason.trim() : "";
  if (reason.length < 5 || reason.length > 1000) return NextResponse.json({ error: "Provide a reason between 5 and 1000 characters" }, { status: 400 });

  const count = await db.transaction(async (tx: any) => {
    const rows = await tx.select({ id: results.id, score: results.score, grade: results.grade, publishedAt: results.publishedAt })
      .from(results).where(and(eq(results.studentId, studentId), eq(results.published, true)));
    if (!rows.length) return 0;
    await tx.update(results).set({ published: false, publishedAt: null })
      .where(and(eq(results.studentId, studentId), eq(results.published, true)));
    for (const row of rows) await tx.insert(auditLogs).values({
      actorId: actor.id,
      action: "withdraw_published_report_card",
      entityType: "result",
      entityId: row.id,
      before: { score: row.score, grade: row.grade, published: true, publishedAt: row.publishedAt },
      after: { published: false, publishedAt: null, reason, withdrawnBy: actor.id },
    });
    return rows.length;
  });
  if (!count) return NextResponse.json({ error: "No published results were found for this student" }, { status: 404 });
  return NextResponse.json({ ok: true, withdrawnResults: count, message: "Report card withdrawn. Marks remain saved for admin correction and recomputation." });
}

export async function GET(request: Request, { params }: { params: Promise<{ studentId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["admin", "super_admin", "head_academics"].includes(actor.role)) {
    return NextResponse.json({ error: "Only administrators and the Head of Academics can view published student report cards" }, { status: 403 });
  }

  const { studentId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studentId)) {
    return NextResponse.json({ error: "Invalid student ID" }, { status: 400 });
  }

  try {
    const [student] = await db.select({
      id: users.id,
      role: users.role,
      firstName: users.firstName,
      lastName: users.lastName,
      displayName: users.displayName,
      registrationNumber: users.registrationNumber,
      documentStampedAt: users.documentStampedAt,
      documentStamperName: users.documentStamperName,
      documentStamperTitle: users.documentStamperTitle,
    }).from(users).where(and(eq(users.id, studentId), eq(users.role, "student"), isNull(users.deletedAt))).limit(1);
    if (!student) return NextResponse.json({ error: "Student account not found" }, { status: 404 });
    if (!student.documentStampedAt || !student.documentStamperName || !student.documentStamperTitle) {
      return NextResponse.json({ error: "Stamp this student’s official record before viewing the report card" }, { status: 409 });
    }

    const [publishedResults, enrollmentRows] = await Promise.all([
      db.select({
        title: exams.title,
        score: results.score,
        grade: results.grade,
        listening: results.listening,
        speaking: results.speaking,
        writing: results.writing,
        reading: results.reading,
        translation: results.translation,
        grammar: results.grammar,
        departmentCode: departments.code,
        levelName: levels.name,
        comments: results.comments,
        startsAt: exams.startsAt,
        publishedAt: results.publishedAt,
        promotionStatus: results.promotionStatus,
        classId: results.classId,
      }).from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .leftJoin(classes, eq(results.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(results.studentId, studentId), eq(results.published, true)))
        .orderBy(asc(exams.startsAt), asc(exams.title)),
      db.select({ classId: classes.id, className: classes.name, departmentName: departments.name, levelName: levels.name })
        .from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(enrolments.studentId, studentId), eq(enrolments.status, "active"), isNull(classes.deletedAt))),
    ]);
    if (!publishedResults.length) return NextResponse.json({ error: "This student has no published results to include in a report card" }, { status: 404 });

    const classIds: string[] = [...new Set<string>([
      ...enrollmentRows.map((row) => String(row.classId)),
      ...publishedResults.map((row) => row.classId).filter((id): id is string => Boolean(id)),
    ])];
    const completedSessions = classIds.length
      ? await db.select({ id: timetableSessions.id, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
          .from(timetableSessions)
          .where(and(inArray(timetableSessions.classId, classIds), lte(timetableSessions.endsAt, new Date())))
      : [];
    const sessionIds = completedSessions.map((session) => session.id);
    const attendanceRows = sessionIds.length
      ? await db.select({ sessionId: attendance.sessionId, studentId: attendance.studentId, status: attendance.status, checkInAt: attendance.checkInAt, checkOutAt: attendance.checkOutAt })
          .from(attendance)
          .where(and(eq(attendance.studentId, studentId), inArray(attendance.sessionId, sessionIds)))
      : [];

    const latestResult = [...publishedResults].sort((a, b) =>
      (b.publishedAt?.getTime() ?? b.startsAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? a.startsAt?.getTime() ?? 0),
    )[0];
    const dates = publishedResults.map((row) => row.startsAt ?? row.publishedAt).filter((date): date is Date => Boolean(date)).sort((a, b) => a.getTime() - b.getTime());
    const dateLabel = (date: Date) => new Intl.DateTimeFormat("en-UG", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Kampala" }).format(date);
    const reportingPeriod = dates.length
      ? dates.length === 1 || dateLabel(dates[0]) === dateLabel(dates[dates.length - 1])
        ? dateLabel(dates[0])
        : `${dateLabel(dates[0])} to ${dateLabel(dates[dates.length - 1])}`
      : "As results are published";
    const attendanceSummary = calculateAttendanceSummary(completedSessions, attendanceRows, studentId);
    const name = [student.firstName, student.lastName].filter(Boolean).join(" ").trim() || student.displayName || "Student";
    const [logoJpeg, watermarkPng, stampLogoJpeg] = await Promise.all([readReportCardLogoJpeg(), readReportCardWatermarkPng(), readDlaLogoJpeg()]);
    const pdf = await createReportCardPdf({
      studentName: name.toLocaleLowerCase("en").trim() === "emmanuel denis taban" ? "Emmanuel Denis" : name,
      registrationNumber: student.registrationNumber ?? "Pending assignment",
      language: enrollmentRows.map((row) => row.departmentName).filter(Boolean).join(", ") || "Pending placement",
      departmentCode: publishedResults.find((row) => row.departmentCode)?.departmentCode ?? null,
      level: latestResult?.levelName ?? (enrollmentRows.map((row) => row.levelName).filter(Boolean).join(", ") || "Not assigned"),
      reportingPeriod,
      date: dateLabel(new Date()),
      assessments: [...publishedResults]
        .sort((a, b) => (b.publishedAt?.getTime() ?? b.startsAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? a.startsAt?.getTime() ?? 0))
        .map((row) => ({ title: row.title ?? "Assessment", score: row.score, grade: row.grade, listening: row.listening, speaking: row.speaking, writing: row.writing, reading: row.reading, translation: row.translation, grammar: row.grammar, departmentCode: row.departmentCode })),
      attendance: attendanceSummary,
      strengths: latestResult?.score !== null && latestResult?.score !== undefined && latestResult.score >= 80
        ? "Excellent achievement across the published assessments. The student demonstrates strong understanding and consistent effort."
        : "The student has completed the published assessments and is building a foundation in the course modules.",
      areasForImprovement: latestResult?.score !== null && latestResult?.score !== undefined && latestResult.score < 60
        ? "Continue practising the course modules and review areas where marks were lower. Regular guided practice will support progress."
        : "Continue developing accuracy and confidence through regular practice, reading, listening and speaking activities.",
      recommendation: latestResult?.comments?.trim() || (latestResult?.score !== null && latestResult?.score !== undefined && latestResult.score >= 80
        ? "Commendable work. Maintain this excellent progress and continue applying the language skills in practical communication."
        : latestResult?.score !== null && latestResult?.score !== undefined && latestResult.score >= 60
          ? "Good progress. Keep practising consistently to strengthen each language skill and build confidence at the next level."
          : "Keep working steadily through the course modules. Regular practice and support will help improve the next assessment result."),
      finalGrade: latestResult?.grade ?? "See published results",
      status: latestResult?.promotionStatus?.replaceAll("_", " ") ?? "Results published",
      logoJpeg,
      watermarkPng,
      stamp: {
        stamperName: student.documentStamperName.replace(/\s+Taban\s*$/i, ""),
        stamperTitle: student.documentStamperTitle,
        date: student.documentStampedAt.toISOString().slice(0, 10),
        logoJpeg: stampLogoJpeg,
      },
    });
    const download = new URL(request.url).searchParams.get("download") === "1";
    const registration = (student.registrationNumber ?? "student").replaceAll("/", "-");
    return new Response(pdf, { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="dla-report-card-${registration}.pdf"`,
      "Cache-Control": "private, no-store, max-age=0, must-revalidate",
      "Pragma": "no-cache",
      "X-DLA-Report-Template": REPORT_CARD_TEMPLATE_VERSION,
    } });
  } catch (error) {
    console.error("Could not generate admin report-card preview", error);
    return NextResponse.json({ error: "The published report card could not be generated. Check the report-card assets and database connection." }, { status: 500 });
  }
}
