export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import BrowsePage from "@/components/BrowsePage";
import { getBrowseSummary, getCountries, getServerPage } from "@/lib/speedtest/queries";

export const metadata: Metadata = {
  title: "Ookla Speedtest server list",
  description: "Every Ookla Speedtest server worldwide, searchable by country, city, sponsor and network, with live health, uptime and TCP connect latency checked every minute.",
  alternates: { canonical: "/speedtest" },
};

export default async function SpeedtestPage() {
  const [summary, initial, countries] = await Promise.all([getBrowseSummary({ all: true }), getServerPage(), getCountries()]);

  // Fresh deploy before the first import: render an empty directory rather than a 404.
  const empty = { total: 0, health: { online: 0, degraded: 0, offline: 0, notChecked: 0 }, countries: [], cities: [], sponsors: [], asns: [] };

  return (
    <BrowsePage
      eyebrow="Speedtest"
      title="Speedtest servers"
      subtitle="Ookla speedtest servers from the weekly import, with health from TCP connection checks made by this site."
      summary={summary ?? empty}
      show={["countries", "sponsors", "asns"]}
      initial={initial}
      scope={{}}
      countries={countries}
      actions={[{ href: "/discover?services=speedtest", label: "View on map" }]}
    />
  );
}
