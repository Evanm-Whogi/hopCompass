import type { MetadataRoute } from "next";
import { inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { atlasProbes, iperf3Servers, speedtestServers } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { asnHref, countryHref, iperf3Href, probeHref, sponsorHref, speedtestHref } from "@/lib/links";
import { getBrowseLinks } from "@/lib/overview";

export const dynamic = "force-dynamic";

// Served at /sitemap/<id>.xml (listed in robots.ts). Split by kind because together they pass the 50,000-URL limit per sitemap:
// 0 = top pages and country/network/sponsor pages, 1 = speedtest servers, 2 = iperf3 servers and Atlas probes.
export const SITEMAP_IDS = ["0", "1", "2"];

export async function generateSitemaps() {
  return SITEMAP_IDS.map((id) => ({ id }));
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const base = requireEnv("SITE_URL");
  const url = (path: string) => ({ url: `${base}${path}` });
  const part = await id;
  if (part === "1") {
    const rows = await db.select({ id: speedtestServers.id, lastImportedAt: speedtestServers.lastImportedAt }).from(speedtestServers);
    return rows.map((server) => ({ url: `${base}${speedtestHref(server.id)}`, lastModified: server.lastImportedAt }));
  }

  if (part === "2") {
    const [iperf3Rows, probeRows] = await Promise.all([
      db.select({ id: iperf3Servers.id }).from(iperf3Servers).where(isNull(iperf3Servers.retiredAt)),
      db
        .select({ id: atlasProbes.id })
        .from(atlasProbes)
        .where(inArray(atlasProbes.status, ["connected", "disconnected"])),
    ]);

    return [...iperf3Rows.map((server) => url(iperf3Href(server.id))), ...probeRows.map((probe) => url(probeHref(probe.id)))];
  }

  const browse = await getBrowseLinks();
  return [
    ...["", "/discover", "/insights", "/speedtest", "/iperf3", "/probes", "/trace", "/countries", "/networks", "/sponsors", "/api-docs", "/privacy", "/terms"].map(url),
    ...[...browse.countries.map(countryHref), ...browse.asns.map(asnHref), ...browse.sponsors.map(sponsorHref)].map(url),
  ];
}
