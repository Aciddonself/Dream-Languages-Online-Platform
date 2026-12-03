import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Keep private portals blocked. Public login pages can be crawled so their
      // noindex metadata is visible to search engines and they stay out of results.
      disallow: ["/admin", "/hoc", "/teacher", "/student", "/finance", "/applicant", "/api"],
    },
    sitemap: "https://dreamlanguagesug.online/sitemap.xml",
    host: "https://dreamlanguagesug.online",
  };
}
