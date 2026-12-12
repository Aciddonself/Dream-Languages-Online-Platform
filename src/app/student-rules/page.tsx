import type { Metadata } from "next";
import Link from "next/link";
import { GlassButton, GlassCard } from "@/components/ui/glass";
import { studentRulesSections } from "@/lib/student-rules";

export const metadata: Metadata = {
  title: "Student Rules and Regulations | Dream Languages Uganda",
  description: "Read DLA's student handbook covering attendance, fees, conduct, assessments, online learning, privacy, and student acknowledgement.",
  alternates: { canonical: "/student-rules" },
};

export default function StudentRulesPage() {
  return <main className="mx-auto min-h-screen max-w-5xl px-5 py-10 md:px-8">
    <header className="mb-7 rounded-3xl bg-[var(--brand-primary)] p-7 text-white shadow-xl">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">Dream Languages Uganda</p>
      <h1 className="display-font mt-2 text-3xl font-bold md:text-4xl">Student Rules and Regulations</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-white/80">Student handbook for DLA language and skills programmes. Read online or download a printable copy for your records.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href="/api/portal/documents/student-rules"><GlassButton className="bg-white text-[var(--brand-primary)]">Download handbook PDF</GlassButton></Link>
        <Link href="/terms-of-service"><GlassButton variant="glass">Website terms</GlassButton></Link>
      </div>
    </header>
    <div className="grid gap-4">
      {studentRulesSections.map((section) => <GlassCard key={section.title} className="p-5 md:p-6">
        <h2 className="mb-3 text-lg font-semibold text-[var(--brand-primary)]">{section.title}</h2>
        <div className="space-y-3 text-sm leading-6 opacity-85">{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
        {section.title === "Student acknowledgement" && <div className="mt-5 grid gap-5 border-t border-[var(--brand-primary)]/15 pt-4 text-sm sm:grid-cols-2">
          <p>Student name: ____________________________________</p><p>Registration number: ___________________________</p>
          <p>Student signature: _________________________________</p><p>Date: _______________________________________</p>
          <p>Parent / guardian (if under 18): _____________________</p><p>Signature: ___________________________________</p>
        </div>}
      </GlassCard>)}
    </div>
    <p className="mt-6 text-xs opacity-65">These school rules complement the <Link className="underline" href="/terms-of-service">website Terms of Service</Link>. If instructions in your approved student agreement differ, contact DLA administration for clarification.</p>
  </main>;
}
