import { NextResponse } from "next/server";
import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { attendance, certificates, classes, departments, enrolments, exams, levels, results, timetableSessions, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { calculateAttendanceSummary } from "@/lib/attendance";
import { createDlaDigitalStampJpeg, createDlaFormPdf, createTextPdf, readDlaLogoJpeg, readProfilePhotoJpeg, readReportCardLogoJpeg, readReportCardWatermarkPng, type PdfStamp } from "@/lib/pdf";
import { createReportCardPdf, REPORT_CARD_TEMPLATE_VERSION } from "@/lib/report-card-pdf";
import { createStudentRegistrationFormPdf } from "@/lib/registration-form-pdf";
import { createStudentRulesPdf } from "@/lib/student-rules-pdf";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ document: string }> },
) {
  const { document } = await params;
  if (document === "student-rules") {
    const rulesPdf = await createStudentRulesPdf(await readDlaLogoJpeg());
    return new Response(rulesPdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="DLA-Student-Rules-and-Regulations.pdf"',
        "Cache-Control": "public, max-age=3600",
      },
    });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student" && user.role !== "applicant") {
    return NextResponse.json({ error: "Student or applicant access required" }, { status: 403 });
  }

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.displayName || user.email;
  const registrationNumber = user.registrationNumber ?? "Pending assignment";
  let title: string;
  let lines: string[];
  let registrationDepartment: string | undefined;
  let registrationLevel: string | undefined;

  if (document === "admission") {
    title = "DLA Admission and Registration Form";
    const [admissionProfile] = await db
      .select({ departmentName: departments.name, levelName: levels.name, gender: users.gender, age: users.age, requestedIntake: users.requestedIntake })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .leftJoin(enrolments, and(eq(enrolments.studentId, users.id), eq(enrolments.status, "active")))
      .leftJoin(classes, eq(enrolments.classId, classes.id))
      .leftJoin(levels, eq(classes.levelId, levels.id))
      .where(eq(users.id, user.id))
      .limit(1);
    lines = [
      "Dream Languages And Adult Literacy Uganda Limited",
      "",
      `Name: ${name}`,
      `Registration number: ${registrationNumber}`,
      `Email: ${user.email}`,
      `Phone: ${user.phone ?? "Not provided"}`,
      `Gender: ${admissionProfile?.gender ?? "Not provided"}`,
      `Age: ${admissionProfile?.age ?? "Not provided"}`,
      `Residence: ${user.address ?? "Not provided"}`,
      `Preferred course: ${admissionProfile?.departmentName ?? "To be confirmed by DLA"}`,
      `Assigned course level: ${admissionProfile?.levelName ?? "Placement pending"}`,
      `Course starting intake: ${admissionProfile?.requestedIntake ?? "To be confirmed by the school"}`,
      `Account status: ${user.status}`,
      `Application date: ${user.createdAt.toISOString().slice(0, 10)}`,
      "",
      user.role === "student" && ["registered", "active"].includes(user.status)
        ? "ADMISSION CONFIRMED: Dream Languages And Adult Literacy Uganda Limited is pleased to welcome you as a student. Your admission is recorded for the language course and placement shown in this letter."
        : "APPLICATION RECORD: This document confirms the registration details currently held by DLA. Admission and class placement remain subject to confirmation by the Admissions Office.",
      "",
      `Your recorded course placement is ${admissionProfile?.departmentName ?? "awaiting language department confirmation"} at ${admissionProfile?.levelName ?? "a level to be confirmed after placement"}. The intake recorded for your application is ${admissionProfile?.requestedIntake ?? "to be confirmed directly by the Admissions Office"}. Your class timetable will show the approved teaching days, lesson times, and first class date when they are published.`,
      "",
      "DLA provides structured language learning through guided lessons, practical communication, class activities, and assessments appropriate to the learner’s course and level. Teachers support students as they develop listening, speaking, reading, writing, grammar, vocabulary, and confidence in using the language.",
      "",
      "To make the most of your studies, attend your scheduled lessons, participate respectfully, complete assigned practice and assessments, and contact your teacher or the school when you need academic support. Your progress and any movement to another course level are recorded through the school’s academic review process.",
      "",
      "Keep your registration number safe and use it when contacting DLA. Your student portal provides your timetable, learning materials, attendance, fee schedule, notifications, and any results approved for release. Please contact the Admissions Office if your personal or course information needs correction.",
      "",
      "We congratulate you on beginning your learning journey and wish you steady progress, confidence, and success throughout your studies at Dream Languages Uganda.",
      "",
      "Issued by the DLA Admissions Office · Dream Languages And Adult Literacy Uganda Limited",
    ];
  } else if (document === "registration") {
    title = "DLA Student Registration Form";
    const [registrationCourse] = await db.select({ departmentName: departments.name, levelName: levels.name })
      .from(enrolments)
      .innerJoin(classes, eq(enrolments.classId, classes.id))
      .leftJoin(departments, eq(classes.departmentId, departments.id))
      .leftJoin(levels, eq(classes.levelId, levels.id))
      .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active")))
      .limit(1);
    registrationDepartment = registrationCourse?.departmentName ?? undefined;
    registrationLevel = registrationCourse?.levelName ?? undefined;
    lines = [
      "Dream Languages And Adult Literacy Uganda Limited",
      "Please print this form, check the details, complete any blank fields, sign it, and bring it to the school.",
      "",
      `Name: ${name}`,
      `Registration number: ${registrationNumber}`,
      `Email: ${user.email}`,
      `Phone: ${user.phone ?? ""}`,
      `Gender: ${user.gender ?? ""}`,
      `Age: ${user.age ?? ""}`,
      `Date of birth: ${user.dateOfBirth ?? ""}`,
      `Residence: ${user.address ?? ""}`,
      "Nationality: ______________________________________________",
      "Language department: _____________________________________",
      "Level / class: _____________________________________________",
      "Study mode: ______________________________________________",
      "Parent / next of kin: ________________________________________",
      "Relationship: ______________________________________________",
      "Next of kin phone: _________________________________________",
      "Medical or accessibility notes: _______________________________",
      "Student signature: ________________________  Date: ____________",
      "School officer: ___________________________  Date: ____________",
    ];
  } else if (["results", "test-report", "final-report"].includes(document)) {
    if (user.role !== "student") {
      return NextResponse.json({ error: "Results are available after student enrolment" }, { status: 403 });
    }
    if (document === "final-report") {
      const [finalResultDepartments, approvedDepartments] = await Promise.all([
        db.select({ departmentId: classes.departmentId }).from(results)
          .innerJoin(exams, eq(results.examId, exams.id)).leftJoin(classes, eq(results.classId, classes.id))
          .where(and(eq(results.studentId, user.id), eq(results.published, true), eq(exams.assessmentType, "final_exam"))),
        db.select({ departmentId: certificates.departmentId }).from(certificates).where(eq(certificates.studentId, user.id)),
      ]);
      const requiredDepartmentIds = [...new Set(finalResultDepartments.map((row) => row.departmentId).filter((id): id is string => Boolean(id)))];
      const approvedDepartmentIds = new Set(approvedDepartments.map((row) => row.departmentId).filter((id): id is string => Boolean(id)));
      if (requiredDepartmentIds.some((id) => !approvedDepartmentIds.has(id))) return NextResponse.json({ error: "Your final report card is available after an administrator approves course completion and zero-balance clearance for each language department." }, { status: 403 });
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
          listening: results.listening,
          speaking: results.speaking,
          writing: results.writing,
          reading: results.reading,
          translation: results.translation,
          grammar: results.grammar,
          departmentCode: departments.code,
          levelName: levels.name,
          comments: results.comments,
          assessmentType: exams.assessmentType,
          startsAt: exams.startsAt,
          publishedAt: results.publishedAt,
          promotionStatus: results.promotionStatus,
          promotionReason: results.promotionReason,
          classId: results.classId,
        })
        .from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .leftJoin(classes, eq(results.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(...resultFilters)),
      db
        .select({ classId: classes.id, className: classes.name, departmentName: departments.name, levelName: levels.name })
        .from(enrolments)
        .innerJoin(classes, eq(enrolments.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .leftJoin(levels, eq(classes.levelId, levels.id))
        .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active"), isNull(classes.deletedAt))),
    ]);

    const classIds: string[] = Array.from(new Set<string>([
      ...enrollmentRows.map((row) => row.classId),
      ...publishedResults.map((row) => row.classId).filter((id): id is string => Boolean(id)),
    ]));
    const completedSessions = classIds.length
      ? await db.select({ id: timetableSessions.id, startsAt: timetableSessions.startsAt, endsAt: timetableSessions.endsAt })
          .from(timetableSessions)
          .where(and(inArray(timetableSessions.classId, classIds), lte(timetableSessions.endsAt, new Date())))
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
      departmentCode: publishedResults.find((row) => row.departmentCode)?.departmentCode ?? null,
      level: latestResult?.levelName ?? (enrollmentRows.map((row) => row.levelName).filter(Boolean).join(", ") || "Not assigned"),
      reportingPeriod,
      date: dateLabel(new Date()),
      assessments: [...publishedResults]
        .sort((a, b) => (b.publishedAt?.getTime() ?? b.startsAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? a.startsAt?.getTime() ?? 0))
        .map((result) => ({ title: result.title ?? "Assessment", score: result.score, grade: result.grade, listening: result.listening, speaking: result.speaking, writing: result.writing, reading: result.reading, translation: result.translation, grammar: result.grammar, departmentCode: result.departmentCode })),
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
        "X-DLA-Report-Template": REPORT_CARD_TEMPLATE_VERSION,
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
  const pdf = document === "admission" || document === "registration"
    ? document === "registration"
      ? await createStudentRegistrationFormPdf({
          name,
          registrationNumber,
          email: user.email,
          phone: user.phone ?? undefined,
          gender: user.gender ?? undefined,
          birthDate: user.dateOfBirth ? new Date(user.dateOfBirth).toLocaleDateString("en-UG") : undefined,
          age: user.age === null ? undefined : String(user.age),
          nationality: user.nationality ?? undefined,
          residence: user.address ?? undefined,
          department: registrationDepartment,
          level: registrationLevel,
          studyMode: user.studyMode ?? undefined,
          logoJpeg: await readDlaLogoJpeg(),
        })
      : await createDlaFormPdf(title, lines, await readDlaLogoJpeg())
    : createTextPdf(title, lines, portrait, stamp);
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="dla-${document}-${registrationNumber.replaceAll("/", "-")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
