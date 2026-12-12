export function StudentIdCard({
  name,
  registrationNumber,
  department,
  level,
  photoUrl,
  verificationUrl,
}: {
  name: string;
  registrationNumber: string;
  department: string;
  level: string;
  photoUrl?: string;
  verificationUrl?: string;
}) {
  return (
    <div
      className="relative aspect-[1.586] w-full max-w-[440px] overflow-hidden rounded-2xl select-none glass"
      style={{ background: "var(--surface-strong)" }}
    >
      <div
        className="h-2 w-full"
        style={{ background: "linear-gradient(90deg, var(--brand-primary), var(--brand-accent))" }}
      />
      <div className="relative h-full p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/dla-logo.png"
            alt="DLA"
            className="h-8 w-auto"
          />
          <div>
            <div className="text-xs uppercase tracking-widest opacity-70">Dream Languages Uganda</div>
            <div className="text-sm font-bold">Student Identity Card</div>
          </div>
        </div>
        <div className="flex h-[58%] items-center gap-4">
          <div className="order-2 h-full w-[22%] shrink-0 overflow-hidden rounded-lg glass flex items-center justify-center">
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt={name} className="h-full w-full bg-[var(--surface)] object-cover" />
            ) : (
              <span className="text-3xl">👤</span>
            )}
          </div>
          <div className="order-1 min-w-0 flex-1">
            <div className="text-lg font-bold truncate">{name}</div>
            <div className="text-xs opacity-70 mt-1">Registration No.</div>
            <div className="font-mono text-sm font-semibold tracking-wider">{registrationNumber}</div>
            <div className="text-xs opacity-70 mt-2">{department} · {level}</div>
          </div>
        </div>
        <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
          {verificationUrl && <img src={`https://quickchart.io/qr?text=${encodeURIComponent(verificationUrl)}&size=100&margin=1&format=png`} alt="Scan to verify student ID" className="h-12 w-12 rounded bg-white p-0.5" />}
          <div className="text-right text-[10px] opacity-60">Valid for current academic year</div>
        </div>
      </div>
    </div>
  );
}
