import Image from "next/image";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { StudentDocumentStampControl } from "@/components/student-document-stamp-control";
import { db } from "@/db";
import { classes, enrolments, users } from "@/db/schema";
import { requireRole } from "@/lib/rbac";
import type { NavItem } from "@/lib/portal-nav";

const nav: NavItem[] = [
  { href: "/teacher", label: "Dashboard", icon: "🏠" },
  { href: "/teacher/classes", label: "My Classes", icon: "📚" },
  { href: "/teacher/student-documents", label: "Student document stamps", icon: "🪪" },
];

export default async function TeacherStudentDocumentsPage() {
  const teacher = await requireRole(["teacher"]);
  const rows = await db.select({
    id: users.id,
    name: users.displayName,
    registrationNumber: users.registrationNumber,
    avatarStorageKey: users.avatarStorageKey,
    documentStampedAt: users.documentStampedAt,
    documentStamperName: users.documentStamperName,
    documentStamperTitle: users.documentStamperTitle,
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
    .orderBy(asc(classes.name), asc(users.registrationNumber));
  type StudentDocumentRow = {
    id: string;
    name: string | null;
    registrationNumber: string | null;
    avatarStorageKey: string | null;
    documentStampedAt: Date | null;
    documentStamperName: string | null;
    documentStamperTitle: string | null;
    className: string;
  };
  const students = [...new Map((rows as StudentDocumentRow[]).map((row) => [row.id, row] as const)).values()];

  return (
    <PortalShell title="Student Documents" nav={nav}>
      <h1 className="display-font mb-2 text-3xl font-bold">Student ID and report card stamps</h1>
      <p id="report-cards" className="mb-2 scroll-mt-4 text-sm opacity-70">Published assessment results form the student report card. The saved DLA stamp appears when the student downloads the report.</p>
      <p className="mb-5 text-sm opacity-70">Stamp documents only for students enrolled in your assigned classes. Enter the signatory name and title to print on the official DLA stamp.</p>
      <div id="stamp-controls" className="grid scroll-mt-4 gap-3">
        {students.length ? students.map((student) => (
          <GlassCard key={student.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              {student.avatarStorageKey ? <Image src={`/api/portal/profile-photo?userId=${student.id}`} alt={`${student.name ?? "Student"} passport photo`} width={48} height={60} unoptimized className="h-[60px] w-12 rounded-lg object-contain" /> : <div className="grid h-[60px] w-12 place-items-center rounded-lg bg-white/10 text-xs">No photo</div>}
              <div>
                <h2 className="font-semibold">{student.name ?? "Student"}</h2>
                <p className="font-mono text-xs opacity-70">{student.registrationNumber ?? "Registration number pending"} · {student.className}</p>
              </div>
            </div>
            <StudentDocumentStampControl
              studentId={student.id}
              stampedAt={student.documentStampedAt ? new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" }).format(student.documentStampedAt) : null}
              stamperName={student.documentStamperName}
              stamperTitle={student.documentStamperTitle}
            />
          </GlassCard>
        )) : <GlassCard className="p-5 text-sm opacity-70">No active students are enrolled in your assigned classes.</GlassCard>}
      </div>
    </PortalShell>
  );
}
