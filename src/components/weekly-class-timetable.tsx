import Link from "next/link";
import { GlassCard } from "@/components/ui/glass";

export type WeeklyClass = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  deliveryMode: "online" | "physical";
  room: string | null;
  meetUrl: string | null;
  className: string | null;
  teacherName?: string | null;
  publicationStatus?: string;
  scheduleType?: string;
};

export function WeeklyClassTimetable({ sessions, href, emptyMessage = "No classes are scheduled for the next seven days." }: { sessions: WeeklyClass[]; href: string; emptyMessage?: string }) {
  return <GlassCard className="mb-6 p-5" strong>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-lg">This week’s timetable</h2><p className="text-sm opacity-70">Class, level, day, time, and whether the lesson is online or in person.</p></div><Link href={href} className="btn-glass rounded-lg px-3 py-2 text-sm font-semibold">Open full timetable</Link></div>
    {sessions.length ? <ol className="grid gap-2">{sessions.map((session) => <li key={session.id} className="grid gap-2 rounded-xl border border-[var(--border)] p-3 sm:grid-cols-[minmax(140px,0.65fr)_minmax(0,2fr)_auto] sm:items-center">
      <div><div className="font-semibold">{new Intl.DateTimeFormat("en-UG", { weekday: "long", timeZone: "Africa/Kampala" }).format(session.startsAt)}</div><div className="text-xs opacity-70">{new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" }).format(session.startsAt)}</div></div>
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><div className="font-semibold">{session.title}</div>{session.scheduleType && session.scheduleType !== "class" && <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold">{session.scheduleType === "exam" ? "Level exam" : "Next-level report back"}</span>}</div><div className="text-sm opacity-75">{session.className ?? "Class"}{session.teacherName ? " · " + session.teacherName : ""}</div><div className="text-xs opacity-70">{new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", hour: "numeric", minute: "2-digit" }).format(session.startsAt)} to {new Intl.DateTimeFormat("en-UG", { timeZone: "Africa/Kampala", hour: "numeric", minute: "2-digit" }).format(session.endsAt)} EAT{session.room ? " · " + session.room : ""}</div></div>
      <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${session.deliveryMode === "online" ? "bg-blue-500/15 text-blue-700" : "bg-amber-500/15 text-amber-800"}`}>{session.deliveryMode === "online" ? "Online" : "Physical"}</span>{session.publicationStatus && session.publicationStatus !== "published" && <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-800">Awaiting approval</span>}{session.deliveryMode === "online" && session.meetUrl && session.publicationStatus === "published" && <a href={"/api/portal/sessions/" + session.id + "/join"} className="btn-glass btn-glass-primary rounded-lg px-3 py-1.5 text-xs font-bold">Join Meet</a>}</div>
    </li>)}</ol> : <p className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-sm opacity-70">{emptyMessage}</p>}
  </GlassCard>;
}
