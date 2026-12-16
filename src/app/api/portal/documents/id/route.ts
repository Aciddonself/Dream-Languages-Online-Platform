import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { classes, departments, enrolments, levels } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createStudentIdCardPdf, readDlaLogoJpeg, readProfilePhotoJpeg } from "@/lib/pdf";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (user.role !== "student") return NextResponse.json({ error: "Student access required" }, { status: 403 });
  if (!user.registrationNumber) return NextResponse.json({ error: "Your student ID is available after a registration number is assigned." }, { status: 409 });
  if (!user.avatarStorageKey) return NextResponse.json({ error: "Upload a passport photo before downloading your student ID." }, { status: 409 });
  if (!user.documentStampedAt || !user.documentStamperName || !user.documentStamperTitle) {
    return NextResponse.json({ error: "Your student ID is waiting for an official administrator or Head of Academics stamp." }, { status: 409 });
  }

  const [academicProfile] = await db.select({ department: departments.name, level: levels.name })
    .from(enrolments).innerJoin(classes, eq(enrolments.classId, classes.id))
    .leftJoin(departments, eq(classes.departmentId, departments.id)).leftJoin(levels, eq(classes.levelId, levels.id))
    .where(and(eq(enrolments.studentId, user.id), eq(enrolments.status, "active"))).limit(1);
  const name = user.displayName || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  const [photo, logo] = await Promise.all([readProfilePhotoJpeg(user.avatarStorageKey), readDlaLogoJpeg()]);
  if (!photo) return NextResponse.json({ error: "A supported passport photo is required to issue your student ID." }, { status: 409 });
  const issued = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Kampala" }).format(user.documentStampedAt);
  const pdf = await createStudentIdCardPdf({
    name, registrationNumber: user.registrationNumber,
    department: academicProfile?.department ?? "Placement pending", level: academicProfile?.level ?? "Not assigned",
    status: user.status, issued, photoJpeg: photo, logoJpeg: logo,
  });
  return new Response(pdf, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="dla-student-id-${user.registrationNumber.replaceAll("/", "-")}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
