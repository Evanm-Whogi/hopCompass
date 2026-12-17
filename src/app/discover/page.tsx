export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import Discover from "@/components/Discover";
import { requireEnv } from "@/lib/env";
import { parseDiscoverParams, toDiscoverQuery } from "@/lib/discover";
import { getIperf3MapServers } from "@/lib/iperf3/queries";
import { getCountries, getMapServers } from "@/lib/speedtest/queries";

export const metadata: Metadata = {
  title: "Network test server map",
  description: "Interactive world map of Ookla speedtest servers, public iperf3 servers and RIPE Atlas probes. Find the nearest test server and filter by health, country and network.",
  alternates: { canonical: "/discover" },
};

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { filters, near } = parseDiscoverParams(await searchParams);
  const [speedtest, iperf3, speedtestCountries] = await Promise.all([getMapServers(), getIperf3MapServers(), getCountries()]);

  const servers = [...speedtest, ...iperf3];
  const countries = [...new Set([...speedtestCountries, ...iperf3.map((server) => server.country).filter((country) => country !== "Unknown")])].sort();
  // Read at request time so one built image works with any basemap provider.
  const mapStyles = { light: requireEnv("MAP_STYLE_LIGHT_URL"), dark: requireEnv("MAP_STYLE_DARK_URL") };

  return <Discover key={toDiscoverQuery(filters, near)} initialFilters={filters} initialNear={near} servers={servers} countries={countries} mapStyles={mapStyles} />;
}
