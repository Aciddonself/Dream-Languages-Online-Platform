import Link from "next/link";
import { GlassCard } from "@/components/ui/glass";
import { db } from "@/db";
import { schoolHolidays, websiteTimetableEntries } from "@/db/schema";
import { and, asc, eq, sql } from "drizzle-orm";
import { expectedMuslimHolidays } from "@/lib/muslim-holidays";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DLA Website Timetable and School Holidays",
  description: "See public events and observances published by Dream Languages Uganda. Class timetables are available in student and teacher portals.",
  alternates: { canonical: "/timetable" },
};

export const dynamic = "force-dynamic";

const TZ = "Africa/Kampala";
const dayLabel = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const clock = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });

export default async function TimetablePage() {
  let sessions: Array<{ id: string; title: string; description: string | null; startsAt: Date; endsAt: Date; location: string | null; deliveryMode: string }> = [];
  let approvedHolidays: Array<{ id: string; title: string; startsOn: string; endsOn: string | null; details: string | null }> = [];

  try {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    [sessions, approvedHolidays] = await Promise.all([db
      .select({
        id: websiteTimetableEntries.id,
        title: websiteTimetableEntries.title,
        description: websiteTimetableEntries.description,
        startsAt: websiteTimetableEntries.startsAt,
        endsAt: websiteTimetableEntries.endsAt,
        location: websiteTimetableEntries.location,
        deliveryMode: websiteTimetableEntries.deliveryMode,
      })
      .from(websiteTimetableEntries)
      .where(and(sql`${websiteTimetableEntries.endsAt} >= now()`, eq(websiteTimetableEntries.status, "published")))
      .orderBy(asc(websiteTimetableEntries.startsAt))
      .limit(200),
      db.select({
        id: schoolHolidays.id,
        title: schoolHolidays.title,
        startsOn: schoolHolidays.startsOn,
        endsOn: schoolHolidays.endsOn,
        details: schoolHolidays.details,
      }).from(schoolHolidays)
        .where(and(
          eq(schoolHolidays.status, "approved"),
          sql`COALESCE(${schoolHolidays.endsOn}, ${schoolHolidays.startsOn}) >= ${today}::date`,
        ))
        .orderBy(asc(schoolHolidays.startsOn))
        .limit(100),
    ]);
  } catch (error) {
    console.warn("Timetable DB fetch error, using fallback:", error);
  }

  const days = new Map<string, typeof sessions>();
  for (const s of sessions) {
    const key = dayLabel(s.startsAt);
    days.set(key, [...(days.get(key) ?? []), s]);
  }
  const publishedEidNames = approvedHolidays.map((holiday) => holiday.title.toLowerCase());
  const upcomingMuslimHolidays = expectedMuslimHolidays.filter((holiday) => {
    const inFuture = holiday.startsOn >= new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date());
    const alreadyPublished = publishedEidNames.some((title) => title.includes(holiday.matchTitle.toLowerCase()));
    return inFuture && !alreadyPublished;
  });

  return (
    <main className="min-h-screen px-6 py-10 max-w-5xl mx-auto space-y-10">
      <div>
        <h1 className="text-4xl mb-2">Website Timetable</h1>
        <p className="opacity-70">Public events and schedule information published by Dream Languages Uganda. Times are East Africa Time (Uganda, Kenya and Tanzania). Your class timetable is available in your student portal.</p>
      </div>

      <section aria-labelledby="scheduled">
        <h2 id="scheduled" className="text-2xl mb-3">Upcoming public events</h2>
        {days.size ? (
          <div className="space-y-6">
            {[...days].map(([day, list]) => (
              <div key={day}>
                <h3 className="text-lg font-semibold mb-2">{day}</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {list.map((session) => (
                    <GlassCard className="p-5" key={session.id}>
                      <div className="font-semibold">{session.title}</div>
                      <div className="text-sm mt-2">{clock(session.startsAt)} to {clock(session.endsAt)}</div>
                      <div className="text-sm opacity-70 mt-1">{session.deliveryMode === "online" ? "Online event" : "In person"}{session.location ? ` · ${session.location}` : ""}</div>
                      {session.description && <p className="mt-2 whitespace-pre-wrap text-sm opacity-80">{session.description}</p>}
                    </GlassCard>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <GlassCard className="p-6"><p className="opacity-70">There are no upcoming public timetable entries. Class schedules are shared privately with each assigned class.</p></GlassCard>
        )}
      </section>

      <section aria-labelledby="holidays">
        <h2 id="holidays" className="text-2xl mb-3">Upcoming holidays and observances</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {approvedHolidays.map((holiday) => (
            <GlassCard className="p-5" key={holiday.id}>
              <h3 className="font-bold">{holiday.title}</h3>
              <p className="mt-1 text-sm">{dayLabel(new Date(`${holiday.startsOn}T12:00:00+03:00`))}{holiday.endsOn && holiday.endsOn !== holiday.startsOn ? ` to ${dayLabel(new Date(`${holiday.endsOn}T12:00:00+03:00`))}` : ""}</p>
              {holiday.details && <p className="mt-2 text-sm">{holiday.details}</p>}
            </GlassCard>
          ))}
          {upcomingMuslimHolidays.map((holiday) => (
            <GlassCard className="p-5" key={holiday.title}>
              <h3 className="font-bold">{holiday.title}</h3>
              <p className="mt-1 text-sm">Expected {dayLabel(new Date(`${holiday.startsOn}T12:00:00+03:00`))}</p>
              <p className="mt-2 text-sm">Estimated date. The final date may shift with the moon sighting and Uganda Government announcement.</p>
            </GlassCard>
          ))}
        </div>
      </section>

      <section aria-labelledby="private-class-timetable">
        <h2 id="private-class-timetable" className="text-2xl mb-3">Your class timetable</h2>
        <GlassCard className="p-5"><p className="opacity-75">Class dates, times, locations and online meeting details are visible only to students enrolled in the dedicated class and its assigned teacher.</p><Link href="/login" className="mt-3 inline-flex font-semibold underline">Sign in to view your class timetable</Link><p className="mt-3 text-sm opacity-75">See intake dates, registration deadlines and exam dates on the <Link href="/classes-2027" className="liquid-link rounded-full border border-transparent px-1 py-1 font-semibold">Classes 2027</Link> page.</p></GlassCard>
      </section>
    </main>
  );
}
