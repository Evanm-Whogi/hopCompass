export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import BrowsePage from "@/components/BrowsePage";
import { getProbePage } from "@/lib/atlas/queries";
import { getIperf3Servers } from "@/lib/iperf3/queries";
import { getBrowseSummary, getServerPage } from "@/lib/speedtest/queries";
import { regionNames } from "@/lib/format";

const regionName = (code: string) => regionNames.of(code) ?? code;

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const name = /^[a-z]{2}$/i.test(code) ? regionName(code.toUpperCase()) : code;
  return {
    title: `Speedtest & iperf3 servers in ${name}`,
    description: `Ookla speedtest servers, public iperf3 servers and RIPE Atlas probes in ${name}: live health, uptime, cities, sponsors and networks. Run a traceroute from ${name}.`,
    alternates: { canonical: `/country/${code.toUpperCase()}` },
  };
}

export default async function CountryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!/^[a-z]{2}$/i.test(code)) notFound();
  if (code !== code.toUpperCase()) redirect(`/country/${code.toUpperCase()}`);
  const [summary, initial, iperf3, probePage, connected] = await Promise.all([
    getBrowseSummary({ countryCode: code }),
    getServerPage({ countryCode: code }),
    getIperf3Servers({ countryCode: code }),
    getProbePage({ country: code }),
    getProbePage({ country: code, status: "connected" }),
  ]);

  if (!summary && !iperf3.length && !probePage.total) notFound();
  const name = summary?.countries[0]?.name ?? iperf3[0]?.country ?? regionName(code);

  return (
    <BrowsePage
      eyebrow="Country"
      title={`Network test servers in ${name}`}
      summary={summary}
      show={["cities", "sponsors", "asns"]}
      initial={initial}
      scope={{ countryCode: code }}
      countries={[]}
      iperf3={iperf3}
      probes={{ page: probePage, connected: connected.total, listHref: `/probes?country=${code}`, traceHref: `/trace?type=country&value=${code}` }}
      actions={[
        { href: `/discover?country=${encodeURIComponent(name)}`, label: "View on map" },
        { href: `/feed?country=${code}`, label: "Status feed" },
        { href: "/insights", label: "Compare countries in Insights" },
      ]}
    />
  );
}
