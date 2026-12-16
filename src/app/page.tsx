import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { GlassCard, GlassButton, Badge } from "@/components/ui/glass";
import { CountUpStats } from "@/components/count-up-stats";
import { SocialLinksDisplay } from "@/components/social-links-display";
import { HomeHeroCarousel } from "@/components/home-hero-carousel";
import {
  getPublicDepartments,
  getPublishedFaqs,
  getPublishedNews,
  getPublishedPartners,
  getPublishedTestimonials,
} from "@/lib/public-content";
import { getSocialLinks } from "@/lib/social-links";
import { getSiteImages } from "@/lib/site-images";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Language School in Uganda | French, German, English and More",
  description: "Study French, German, English, Spanish, Mandarin, Kiswahili and other languages with Dream Languages Uganda. Compare programmes, study online or in class, and apply for an intake.",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [depts, tests, faqList, partnerList, news, socialLinks, siteImages] = await Promise.all([
    getPublicDepartments(),
    getPublishedTestimonials(),
    getPublishedFaqs(),
    getPublishedPartners(),
    getPublishedNews(),
    getSocialLinks(),
    getSiteImages(),
  ]);
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: "Dream Languages and Adult Literacy",
    alternateName: "Dream Languages Uganda",
    url: "https://dreamlanguagesug.online",
    description: "Language learning, adult literacy and practical education with online and in-person study options in Uganda.",
    areaServed: ["Uganda", "East Africa", "Africa", "Worldwide"],
    knowsAbout: depts.filter((department) => department.isLanguage).map((department) => department.name),
    sameAs: socialLinks.map((link) => link.url).filter(Boolean),
    address: {
      "@type": "PostalAddress",
      streetAddress: "Bbunga, Ggaba Road, at St. Karoli Lwanga Catholic Church",
      addressLocality: "Kampala",
      addressCountry: "UG",
    },
  };
  const organizationJson = JSON.stringify(organizationSchema).replace(/</g, "\\u003c");

  return (
    <main className="min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: organizationJson }} />
      {/* Hero */}
      <section className="mx-auto w-full max-w-[1600px] px-3 pt-6 pb-12 sm:px-5 sm:pt-8 sm:pb-14">
        <GlassCard className="source-hero p-5 sm:p-7 md:p-9" strong>
          <div className="w-full">
            <Badge tone="primary">Dream Languages Uganda</Badge>
            <h1 className="hero-heading mt-4">
              Lifelong Training <span>For All Ages</span>
            </h1>
            <p className="mt-4 text-lg opacity-80 max-w-3xl">
              We are a premier language and adult education school offering high-quality education in languages and practical skills to students of all ages and backgrounds.
            </p>
            <HomeHeroCarousel
              firstImage={siteImages.home_hero?.url ?? "/site-media/hero-language-class.jpg"}
              firstAlt={siteImages.home_hero?.altText ?? "Learners taking part in a classroom lesson at Dream Languages"}
            />
            <div className="mx-auto max-w-4xl">
              <p className="mt-3 opacity-80">
                Learn French, German, Chinese, Spanish, English and more from certified tutors, live online or in class. Study at your own pace with small groups, real conversation practice, exam preparation and our Father DLA AI tutor guiding you between lessons.
              </p>
              <ul className="mt-4 grid gap-2 text-sm opacity-90">
                <li>✓ Flexible morning, evening and weekend classes</li>
                <li>✓ Placement test so you start at exactly the right level</li>
                <li>✓ Certificates and exam support for study, work and travel abroad</li>
                <li>✓ A friendly community of learners from every age and background</li>
              </ul>
              <p className="mt-4 font-semibold">Join hundreds of students already building their future with DLA. Your first lesson could be this week.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="https://dreamlanguagesug.online/apply?intake=next"><GlassButton>Book Now</GlassButton></Link>
                <Link href="/courses"><GlassButton variant="glass">Explore Courses</GlassButton></Link>
              </div>
            </div>
          </div>
        </GlassCard>
      </section>

      <CountUpStats />

      <section className="px-6 max-w-6xl mx-auto mb-12">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="display-font text-3xl font-bold mb-2">Learning at DLA</h2>
            <p className="opacity-70">Language training, adult literacy, and practical skills in a welcoming learning community.</p>
          </div>
          <Link href="/about" className="text-sm font-semibold text-[var(--brand-secondary-soft)] hover:underline">Learn about DLA →</Link>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[{ title: "German in 6 Months at DLA", image: "german-class.jpg", alt: "German language learners at DLA", slot: "home_german" as const },
            { title: "Dream Nurses Class 2024", image: "nursing-class.jpg", alt: "DLA nurses learning group", slot: "home_nursing" as const },
            { title: "Confusing German grammar made easy", image: "language-learning.jpg", alt: "Learners taking part in a language lesson", slot: "home_learning" as const },
          ].map((item) => (
            <GlassCard className="overflow-hidden" key={item.image}>
              <div className="home-learning-image">
                <Image src={siteImages[item.slot]?.url ?? `/site-media/${item.image}`} alt={siteImages[item.slot]?.altText ?? item.alt} fill quality={90} sizes="(max-width: 767px) 100vw, 33vw" unoptimized={Boolean(siteImages[item.slot])} />
              </div>
              <div className="p-4 font-semibold">{item.title}</div>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* Departments */}
      <section className="px-6 max-w-6xl mx-auto mb-12">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="display-font text-3xl font-bold mb-1">Our Language Departments</h2>
            <p className="opacity-70">Accredited languages and programmes taught at DLA. Click any department to view curriculum &amp; live classes.</p>
          </div>
          <Link href="/departments" className="text-sm font-semibold text-[var(--brand-secondary-soft)] hover:underline">
            View All Departments →
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {depts.map((d) => (
            <Link key={d.id} href={`/departments/${d.code.toLowerCase()}`} className="group block">
              <GlassCard className="dept-tile p-4 text-center h-full cursor-pointer">
                <div className="text-3xl mb-1.5 transition-transform group-hover:scale-110">{d.flagEmoji ?? "🌐"}</div>
                <div className="font-semibold text-xs">{d.name}</div>
                <div className="text-[10px] opacity-60 mt-0.5 font-mono">{d.code}</div>
              </GlassCard>
            </Link>
          ))}
        </div>
      </section>

      {/* Why choose us */}
      <section className="px-6 max-w-6xl mx-auto mb-12">
        <GlassCard className="p-8">
          <h2 className="display-font text-3xl font-bold mb-3">Why Choose Us To Gain Knowledge!</h2>
          <p className="opacity-80 max-w-3xl">
            We offer an easy interactive study approach that allows our students to interact with native speakers. We also offer free learning materials, brand new effective teaching methods, a wide range of learning options and intensive classes.
          </p>
          <div className="grid md:grid-cols-3 gap-4 mt-6">
            {["Experienced Instructors", "Affordable Courses", "Efficient & Flexible"].map((t) => (
              <GlassCard key={t} className="p-4">
                <div className="font-semibold">{t}</div>
                <div className="text-sm opacity-70 mt-1">Quality education tailored to your schedule.</div>
              </GlassCard>
            ))}
          </div>
        </GlassCard>
      </section>

      <section className="px-6 max-w-6xl mx-auto mb-12">
        <GlassCard className="grid gap-5 p-6 md:grid-cols-[1fr_auto] md:items-center md:p-8">
          <div>
            <h2 className="display-font text-2xl font-bold mb-2">Consultancy for growing businesses</h2>
            <p className="opacity-75">DLA offers consultancy support to clients looking to streamline business operations and build sustainable growth.</p>
          </div>
          <Link href="/contact"><GlassButton variant="glass">Talk to our team</GlassButton></Link>
        </GlassCard>
      </section>

      {/* Testimonials */}
      <section className="px-6 max-w-6xl mx-auto mb-12">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="display-font text-3xl font-bold">Reviews From Students</h2>
          <Link href="/testimonials" className="liquid-link rounded-full border border-transparent px-4 py-1.5 text-sm font-semibold">Read all reviews →</Link>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {tests.map((t) => (
            <GlassCard key={t.id} className="review-card p-5">
              <div className="text-[var(--brand-primary)] mb-2">{"★".repeat(t.rating ?? 5)}</div>
              <p className="review-quote opacity-90">“{t.quote}”</p>
              <div className="mt-3 font-semibold text-sm">{t.authorName}</div>
            </GlassCard>
          ))}
        </div>
      </section>

      {/* News */}
      <section className="px-6 max-w-6xl mx-auto mb-12">
        <h2 className="display-font text-3xl font-bold mb-4">Checkout Our Blog</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {news.map((n) => (
            <GlassCard key={n.id} className="p-5">
              <div className="font-semibold">{n.title}</div>
              <p className="text-sm opacity-70 mt-1">{n.excerpt}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      <section className="px-6 max-w-6xl mx-auto mb-12">
        <GlassCard className="p-6">
          <h2 className="display-font text-2xl font-bold mb-2">Follow Dream Languages</h2>
          <p className="mb-4 text-sm opacity-70">Follow our official pages for school news, learning updates and community stories.</p>
          <SocialLinksDisplay links={socialLinks} />
        </GlassCard>
      </section>

      {/* Partners */}
      <section className="px-6 max-w-6xl mx-auto mb-12">
        <h2 className="display-font text-3xl font-bold mb-4">Our Partners</h2>
        <div className="flex flex-wrap gap-4">
          {[
            { name: "Edu-Tours", image: "edu-tours.jpg", slot: "partner_edu_tours" as const },
            { name: "Besten Technologies", image: "partner-besten.png", slot: "partner_besten" as const },
            { name: "Your Way", image: "partner-your-way.jpg", slot: "partner_your_way" as const },
            { name: "Atrsy", image: "partner-atrsy.png", slot: "partner_atrsy" as const },
          ].map((partner) => (
            <GlassCard key={partner.name} className="grid min-h-24 min-w-40 place-items-center p-4">
              <Image src={siteImages[partner.slot]?.url ?? `/site-media/${partner.image}`} alt={siteImages[partner.slot]?.altText ?? partner.name} width={288} height={128} quality={90} className="max-h-16 max-w-36 object-contain" unoptimized={Boolean(siteImages[partner.slot])} />
            </GlassCard>
          ))}
          {partnerList.map((partner) => <GlassCard key={partner.id} className="px-6 py-4 font-semibold">{partner.name}</GlassCard>)}
        </div>
      </section>

      {/* FAQ */}
      <section className="px-6 max-w-6xl mx-auto mb-16">
        <h2 className="display-font text-3xl font-bold mb-4">FAQs</h2>
        <div className="space-y-3">
          {faqList.map((f) => (
            <GlassCard key={f.id} className="p-5">
              <div className="font-semibold">{f.question}</div>
              <div className="text-sm opacity-70 mt-1">{f.answer}</div>
            </GlassCard>
          ))}
        </div>
      </section>

    </main>
  );
}
