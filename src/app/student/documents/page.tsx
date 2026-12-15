import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { PortalShell } from "@/components/portal-shell";
import { GlassCard } from "@/components/ui/glass";
import { db } from "@/db";
import { exams, results } from "@/db/schema";
import { requireRole } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const nav = [
  { href: "/student", label: "Dashboard", icon: "🏠" },
  { href: "/student/assignments", label: "Assignments", icon: "🗂️" },
  { href: "/student/ai-tutor", label: "AI Tutor", icon: "🎓" },
  { href: "/student/timetable", label: "Timetable", icon: "🗓️" },
  { href: "/student/fees", label: "Fees", icon: "💰" },
  { href: "/student/documents", label: "Documents", icon: "📑" },
  { href: "/student/attendance", label: "Attendance", icon: "✅" },
  { href: "/student/exams", label: "Exams", icon: "📝" },
  { href: "/student/results", label: "Results", icon: "📊" },
  { href: "/student/materials", label: "Materials", icon: "📄" },
  { href: "/student/certificates", label: "Certificates", icon: "🏅" },
];

export default async function StudentDocumentsPage() {
  const user = await requireRole(["student"]);
  const [published] = await db.select({ id: results.id }).from(results)
    .innerJoin(exams, eq(results.examId, exams.id))
    .where(and(eq(results.studentId, user.id), eq(results.published, true))).limit(1);

  const documents = [
    { title: "Admission letter", detail: "Your DLA admission status, course placement, intake information, and student guidance.", href: "/api/portal/documents/admission", label: "Download admission letter" },
    { title: "Registration form", detail: "Print the detailed registration form, complete any blank fields, and submit it to the school.", href: "/api/portal/documents/registration", label: "Download registration form" },
    { title: "Original registration form", detail: "Download the original editable Word registration form.", href: "/forms/DLA_Student_Registration_Form_2027.docx", label: "Download Word form", download: true },
    { title: "Student rules and regulations", detail: "Read the student handbook online or download the official rules document.", href: "/student-rules", label: "Read student rules" },
    { title: "Student rules PDF", detail: "Keep an offline copy of the DLA student rules and regulations.", href: "/api/portal/documents/student-rules", label: "Download rules PDF" },
    ...(published ? [{ title: "Published test and exam results", detail: "Download the results statement released for your student account.", href: "/api/portal/documents/results", label: "Download results PDF" }] : []),
  ];

  return <PortalShell title="Student Portal" nav={nav}>
    <h1 className="display-font mb-2 text-3xl font-bold">Student documents</h1>
    <p className="mb-6 text-sm opacity-65">Your admission, registration, and school documents are collected here so your learning overview can stay focused on classes, attendance, and fees.</p>
    <div className="grid gap-4 md:grid-cols-2">{documents.map((document) => (
      <GlassCard className="flex flex-col items-start gap-4 p-5" key={document.title}>
        <div><h2 className="font-semibold">{document.title}</h2><p className="mt-1 text-sm opacity-70">{document.detail}</p></div>
        <Link className="btn-glass btn-glass-primary mt-auto rounded-xl px-4 py-2 text-sm font-semibold" href={document.href} download={"download" in document ? true : undefined}>{document.label}</Link>
      </GlassCard>
    ))}</div>
  </PortalShell>;
}
