import Image from "next/image";

const photos = [
  { src: "/site-media/hero-language-class.jpg", alt: "Dream Languages students learning together" },
  { src: "/site-media/german-class.jpg", alt: "Students practising a language at DLA" },
  { src: "/site-media/nursing-class.jpg", alt: "DLA learners building practical skills" },
  { src: "/site-media/language-learning.jpg", alt: "A welcoming Dream Languages classroom" },
];

export default function Loading() {
  return (
    <main className="dla-site-loading" aria-busy="true" role="status" aria-label="Loading Dream Languages Uganda">
      <section className="dla-site-loading-card">
        <header className="dla-site-loading-brand">
          <Image src="/dla-logo.png" alt="Dream Languages Uganda logo" width={78} height={78} priority />
          <div>
            <p className="dla-site-loading-name">Dream Languages Uganda</p>
            <p className="dla-site-loading-tagline">Learn. Grow. Belong.</p>
          </div>
        </header>
        <div className="dla-site-loading-photo" aria-hidden="true">
          {photos.map((photo, index) => (
            <Image
              key={photo.src}
              src={photo.src}
              alt={photo.alt}
              fill
              priority={index === 0}
              sizes="(max-width: 700px) 90vw, 760px"
              className="dla-site-loading-slide"
              style={{ animationDelay: `${index * 3}s` }}
            />
          ))}
          <div className="dla-site-loading-caption">A welcoming place to learn languages and grow</div>
        </div>
        <p className="dla-site-loading-message">Preparing your DLA experience…</p>
        <div className="dla-site-loading-track" aria-hidden="true"><span /></div>
      </section>
      <span className="sr-only">Please wait while Dream Languages Uganda loads.</span>
    </main>
  );
}
