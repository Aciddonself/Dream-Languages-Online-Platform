import { NextResponse } from "next/server";
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { attendance, classes, departments, enrolments, exams, levels, results, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { calculateAttendanceSummary } from "@/lib/attendance";
import { createDlaDigitalStampJpeg, createTextPdf, readDlaLogoJpeg, readProfilePhotoJpeg, readReportCardLogoJpeg, readReportCardWatermarkPng, type PdfStamp } from "@/lib/pdf";
import { createReportCardPdf } from "@/lib/report-card-pdf";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ document: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student" && user.role !== "applicant") {
    return NextResponse.json({ error: "Student or applicant access required" }, { status: 403 });
  }

  const { document } = await params;
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.displayName || user.email;
  const registrationNumber = user.registrationNumber ?? "Pending assignment";
  let title: string;
  let lines: string[];

  if (document === "admission") {
    title = "DLA Admission and Registration Form";
    const [admissionProfile] = await db
      .select({ departmentName: departments.name })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .where(eq(users.id, user.id))
      .limit(1);
    lines = [
      "Dream Languages And Adult Literacy Uganda Limited",
      "",
      `Name: ${name}`,
      `Registration number: ${registrationNumber}`,
      `Email: ${user.email}`,
      `Phone: ${user.phone ?? "Not provided"}`,
      `Preferred course: ${admissionProfile?.departmentName ?? "To be confirmed by DLA"}`,
      `Account status: ${user.status}`,
      `Application date: ${user.createdAt.toISOString().slice(0, 10)}`,
      "",
      "This document confirms the registration details recorded by DLA.",
      "Course placement, class, and admission status are subject to school review.",
    ];
  } else if (["results", "test-report", "final-report"].includes(document)) {
    if (user.role !== "student") {
      return NextResponse.json({ error: "Results are available after student enrolment" }, { status: 403 });
    }
    if (!user.documentStampedAt || !user.documentStamperName || !user.documentStamperTitle) {
      return NextResponse.json({ error: "Your report cards are waiting for an official administrator or Head of Academics stamp." }, { status: 409 });
    }
    title = document === "test-report"
      ? "Dream Languages Uganda Test Report Card"
      : document === "final-report"
        ? "Dream Languages Uganda Final Examination Report Card"
        : "Dream Languages Uganda Results Statement";
    const resultFilters = [
      eq(results.studentId, user.id),
      eq(results.published, true),
      ...(document === "test-report" ? [eq(exams.assessmentType, "test")] : []),
      ...(document === "final-report" ? [eq(exams.assessmentType, "final_exam")] : []),
    ];
    const [publishedResults, enrollmentRows] = await Promise.all([
      db
        .select({
          title: exams.title,
          score: results.score,
          grade: results.grade,
          comments: results.comments,
          assessmentType: exams.assessmentType,
          startsAt: exams.startsAt,
          publishedAt: results.publishedAt,
          promotionStatus: results.promotionStatus,
          promotionReason: results.promotionReason,
        })
        .from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .where(and(...resultFilters)),
      db
        .select({ classId: classes.id, className: classes.name, departmentName: departments.name, levelName: levels.name })
        .from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active"), isNull(classes.deletedAt))),
    ]);

    const classIds: string[] = Array.from(new Set<string>(enrollmentRows.map((row) => row.classId)));
    const completedSessions = classIds.length
      ? await db.select({ id: timetableSessions.id, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
          .from(timetableSessions)
          .where(and(inArray(timetableSessions.classId, classIds), isNotNull(timetableSessions.liveEndedAt)))
      : [];
    const sessionIds = completedSessions.map((session) => session.id);
    const attendanceRows = sessionIds.length
      ? await db.select({ sessionId: attendance.sessionId, studentId: attendance.studentId, status: attendance.status, checkInAt: attendance.checkInAt, checkOutAt: attendance.checkOutAt })
          .from(attendance)
          .where(and(eq(attendance.studentId, user.id), inArray(attendance.sessionId, sessionIds)))
      : [];

    const [logoJpeg, watermarkPng, stampLogoJpeg] = await Promise.all([readReportCardLogoJpeg(), readReportCardWatermarkPng(), readDlaLogoJpeg()]);
    const reportNumber = user.registrationNumber ?? "Pending assignment";
    const markedResults = publishedResults.filter((result) => result.score !== null);
    const latestResult = [...publishedResults].sort((a, b) =>
      (b.publishedAt?.getTime() ?? b.startsAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? a.startsAt?.getTime() ?? 0),
    )[0];
    const dates = publishedResults.map((result) => result.startsAt ?? result.publishedAt).filter((date): date is Date => Boolean(date)).sort((a, b) => a.getTime() - b.getTime());
    const dateLabel = (date: Date) => new Intl.DateTimeFormat("en-UG", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Kampala" }).format(date);
    const reportingPeriod = dates.length
      ? dates.length === 1 || dateLabel(dates[0]) === dateLabel(dates[dates.length - 1])
        ? dateLabel(dates[0])
        : `${dateLabel(dates[0])} to ${dateLabel(dates[dates.length - 1])}`
      : "As results are published";
    const signatoryStamp: PdfStamp = {
      stamperName: user.documentStamperName.replace(/\s+Taban\s*$/i, ""),
      stamperTitle: user.documentStamperTitle,
      date: user.documentStampedAt.toISOString().slice(0, 10),
      logoJpeg: stampLogoJpeg,
    };
    const attendanceSummary = calculateAttendanceSummary(completedSessions, attendanceRows, user.id);
    const reportPdf = await createReportCardPdf({
      studentName: name.toLocaleLowerCase("en").trim() === "emmanuel denis taban" ? "Emmanuel Denis" : name,
      registrationNumber: reportNumber,
      language: enrollmentRows.map((row) => row.departmentName).filter(Boolean).join(", ") || "Pending placement",
      level: enrollmentRows.map((row) => row.levelName).filter(Boolean).join(", ") || "Not assigned",
      reportingPeriod,
      date: dateLabel(new Date()),
      assessments: [...publishedResults]
        .sort((a, b) => (b.publishedAt?.getTime() ?? b.startsAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? a.startsAt?.getTime() ?? 0))
        .map((result) => ({ title: result.title ?? "Assessment", score: result.score, grade: result.grade })),
      attendance: attendanceSummary,
      strengths: "See published assessment results",
      areasForImprovement: "Discuss with your teacher",
      recommendation: latestResult?.comments ?? "Continue attending classes and completing assigned work.",
      finalGrade: latestResult?.grade ?? (markedResults.length ? "See results" : "Pending"),
      status: latestResult?.promotionStatus?.replaceAll("_", " ") ?? "Results published",
      logoJpeg,
      watermarkPng,
      stamp: signatoryStamp,
    });
    return new Response(reportPdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="dla-${document}-${reportNumber.replaceAll("/", "-")}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0, must-revalidate",
        "Pragma": "no-cache",
        "X-DLA-Report-Template": "2026-12-11",
      },
    });

  } else {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const portrait = await readProfilePhotoJpeg(user.avatarStorageKey);
  if (["results", "test-report", "final-report"].includes(document) && !portrait) {
    return NextResponse.json({ error: "Upload a passport photo before downloading your report card." }, { status: 409 });
  }
  let stamp: PdfStamp | undefined;
  if (user.documentStampedAt && user.documentStamperName && user.documentStamperTitle) {
    const logoJpeg = await readDlaLogoJpeg();
    stamp = {
      stamperName: user.documentStamperName.replace(/\s+Taban\s*$/i, ""),
      stamperTitle: user.documentStamperTitle,
      date: new Intl.DateTimeFormat("en-UG", { day: "2-digit", month: "long", year: "numeric", timeZone: "Africa/Kampala" }).format(user.documentStampedAt),
      logoJpeg,
      sealJpeg: await createDlaDigitalStampJpeg(user.documentStampedAt.toISOString().slice(0, 10), logoJpeg),
    };
  }
  const pdf = createTextPdf(title, lines, portrait, stamp);
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="dla-${document}-${registrationNumber.replaceAll("/", "-")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
