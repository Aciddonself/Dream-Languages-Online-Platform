import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { classes, departments, examAttempts, exams, results, users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createDlaDigitalStampJpeg, createTextPdf, readDlaLogoJpeg, readProfilePhotoJpeg, type PdfStamp } from "@/lib/pdf";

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
  const name = user.displayName || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  const reportCardName = name.trim().toLocaleLowerCase("en") === "emmanuel denis taban" ? "Emmanuel Denis" : name;
  const registrationNumber = user.registrationNumber ?? "Pending assignment";
  let title: string;
  let lines: string[];

  if (document === "admission") {
    title = "DLA Student Registration Form";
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
    const [publishedResults, submittedAttempts] = await Promise.all([
      db
        .select({
      title: exams.title,
      className: classes.name,
      departmentName: departments.name,
          score: results.score,
          grade: results.grade,
          comments: results.comments,
          assessmentType: exams.assessmentType,
          promotionStatus: results.promotionStatus,
          promotionReason: results.promotionReason,
        })
        .from(results)
        .innerJoin(exams, eq(results.examId, exams.id))
        .innerJoin(classes, eq(exams.classId, classes.id))
        .leftJoin(departments, eq(classes.departmentId, departments.id))
        .where(and(...resultFilters)),
      db
        .select({ title: exams.title, score: examAttempts.score, status: examAttempts.status, submittedAt: examAttempts.submittedAt })
        .from(examAttempts)
        .leftJoin(exams, eq(examAttempts.examId, exams.id))
        .where(document === "results" ? eq(examAttempts.studentId, user.id) : and(eq(examAttempts.studentId, user.id), eq(exams.assessmentType, document === "test-report" ? "test" : "final_exam"))),
    ]);

    if (publishedResults.length === 0) {
      return NextResponse.json({ error: "A report card is available after an assessment result has been computed and published for you." }, { status: 409 });
    }

    lines = [
      "Dream Languages Uganda",
      `Name: ${reportCardName}`,
      `Registration number: ${registrationNumber}`,
      `Language department: ${publishedResults[0]?.departmentName ?? "Not assigned"}`,
      "",
      document === "test-report" ? "Published test results" : document === "final-report" ? "Published final examination results" : "Published results",
      ...(publishedResults.length
        ? publishedResults.map((result) =>
            `${result.title ?? "Assessment"} | ${result.departmentName ?? "Language department"} | ${result.className} | ${result.assessmentType.replaceAll("_", " ")} | Score: ${result.score ?? "Pending"}% | Grade: ${result.grade ?? "Not graded"}${result.comments ? ` | ${result.comments}` : ""}${result.promotionStatus ? ` | Promotion: ${result.promotionStatus}${result.promotionReason ? ` (${result.promotionReason})` : ""}` : ""}`,
          )
        : ["No published results are available yet."]),
      "",
      ...(document === "results" ? ["", "Submitted test and exam attempts"] : []),
      ...(document === "results" && submittedAttempts.length
        ? submittedAttempts.map((attempt) =>
            `${attempt.title ?? "Assessment"} | Status: ${attempt.status} | Submitted: ${attempt.submittedAt?.toISOString().slice(0, 10) ?? "Not submitted"}`,
          )
        : document === "results" ? ["No submitted test or exam attempts are available yet."] : []),
      "",
      "Only results published for this student account are included.",
    ];
  } else {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const portrait = await readProfilePhotoJpeg(user.avatarStorageKey);
  let stamp: PdfStamp | undefined;
  if (user.documentStampedAt && user.documentStamperName && user.documentStamperTitle) {
    const date = new Intl.DateTimeFormat("en-UG", { day: "2-digit", month: "long", year: "numeric", timeZone: "Africa/Kampala" }).format(user.documentStampedAt);
    const logoJpeg = await readDlaLogoJpeg();
    stamp = {
      stamperName: user.documentStamperName.replace(/\s+Taban\s*$/i, ""),
      stamperTitle: user.documentStamperTitle,
      date,
      logoJpeg,
      sealJpeg: await createDlaDigitalStampJpeg(date, logoJpeg),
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
