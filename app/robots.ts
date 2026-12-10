import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

// Cards and preview images stay crawlable (link unfurlers fetch them); the data routes don't.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/api/og", "/api/card/", "/api/profile-card/"], disallow: ["/api/gh/", "/api/crew/"] },
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
