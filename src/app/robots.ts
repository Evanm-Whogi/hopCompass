import type { MetadataRoute } from "next";
import { requireEnv } from "@/lib/env";
import { SITEMAP_IDS } from "@/app/sitemap";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    // API responses are not pages. Traceroute results and /compare are crawlable but carry noindex (a disallowed URL's noindex is never seen).
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/insights/export"] },
    sitemap: SITEMAP_IDS.map((id) => `${requireEnv("SITE_URL")}/sitemap/${id}.xml`),
  };
}
