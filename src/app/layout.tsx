import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { AppToaster } from "@/components/app-toaster";
import { CookieConsent } from "@/components/cookie-consent";
import { GoogleTracking } from "@/components/google-tracking";
import { FirstPartyAnalytics } from "@/components/first-party-analytics";
import { SiteChrome } from "@/components/site-chrome";

// The proxy creates a per-request CSP nonce and Next.js copies it onto its
// inline hydration scripts. Static/ISR HTML would cache an older nonce, causing
// browsers to block hydration and remain on the route loading skeleton. Keep
// the route tree request-rendered so the HTML nonce matches the response CSP.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  metadataBase: new URL("https://dreamlanguagesug.online"),
  title: {
    default: "Dream Languages Uganda",
    template: "%s | DLA",
  },
  description:
    "Learn French, German, English, Spanish, Mandarin, Kiswahili and more with Dream Languages Uganda. Explore online and in-person language classes, adult literacy and study support.",
  alternates: { canonical: "/" },
  icons: {
    icon: "/dla-logo.png",
    apple: "/dla-logo.png",
  },
  openGraph: {
    title: "Dream Languages Uganda | Learn. Grow. Belong.",
    description:
      "Learn French, German, English, Spanish, Mandarin, Kiswahili and more with Dream Languages Uganda. Explore online and in-person language classes, adult literacy and study support.",
    url: "https://dreamlanguagesug.online",
    siteName: "Dream Languages And Adult Literacy",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "Dream Languages And Adult Literacy",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Dream Languages Uganda | Learn. Grow. Belong.",
    description: "Learn languages and practical skills with Dream Languages Uganda. Online and in-person classes for learners of every age.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider>
          <SiteChrome>{children}</SiteChrome>
          <AppToaster />
          <CookieConsent />
          <GoogleTracking />
          <FirstPartyAnalytics />
        </ThemeProvider>
      </body>
    </html>
  );
}
