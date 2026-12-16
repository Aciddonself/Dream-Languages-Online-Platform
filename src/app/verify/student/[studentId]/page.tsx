import { eq } from "drizzle-orm";
import Image from "next/image";
import { db } from "@/db";
import { classes, departments, enrolments, levels, users } from "@/db/schema";
import { GlassCard } from "@/components/ui/glass";

export const dynamic = "force-dynamic";

export default async function VerifyStudentCard({ params }: { params: Promise<{ studentId: string }> }) {
  const { studentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(studentId)) return <VerificationCard valid={false} />;
  const [student] = await db.select({
    id: users.id, name: users.displayName, firstName: users.firstName, lastName: users.lastName,
    registrationNumber: users.registrationNumber, role: users.role, status: users.status,
  }).from(users).where(eq(users.id, studentId)).limit(1);
  if (!student || student.role !== "student" || !student.registrationNumber || !["active", "registered"].includes(student.status)) {
    return <VerificationCard valid={false} />;
  }
  const [placement] = await db.select({ department: departments.name, level: levels.name })
    .from(enrolments).innerJoin(classes, eq(enrolments.classId, classes.id))
    .leftJoin(departments, eq(classes.departmentId, departments.id)).leftJoin(levels, eq(classes.levelId, levels.id))
    .where(eq(enrolments.studentId, student.id)).limit(1);
  return <VerificationCard valid name={student.name || [student.firstName, student.lastName].filter(Boolean).join(" ") || "DLA Student"} registration={student.registrationNumber} department={placement?.department ?? "Pending placement"} level={placement?.level ?? "Not assigned"} status={student.status} />;
}

function VerificationCard({ valid, name, registration, department, level, status }: { valid: boolean; name?: string; registration?: string; department?: string; level?: string; status?: string }) {
  return <main className="grid min-h-screen place-items-center bg-[var(--background)] p-5"><GlassCard strong className="w-full max-w-lg p-8 text-center">
    <Image src="/dla-logo.png" alt="Dream Languages Uganda" width={160} height={130} unoptimized className="mx-auto mb-5 h-16 w-auto" />
    <p className={`mb-3 text-sm font-bold uppercase tracking-widest ${valid ? "text-emerald-700" : "text-red-700"}`}>{valid ? "Verified student identity" : "Student ID could not be verified"}</p>
    {valid ? <><h1 className="display-font text-3xl font-bold">{name}</h1><p className="mt-3 font-mono text-lg">{registration}</p><p className="mt-2">{department} · {level}</p><p className="mt-3 text-sm capitalize opacity-70">Status: {status?.replaceAll("_", " ")}</p></> : <p className="opacity-70">This card is invalid, inactive, or no longer in the DLA student registry.</p>}
    <p className="mt-7 text-xs opacity-60">Dream Languages Uganda · dreamlanguagesug.online</p>
  </GlassCard></main>;
}
