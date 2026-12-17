export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import BrowsePage from "@/components/BrowsePage";
import { getAsName, getProbePage } from "@/lib/atlas/queries";
import { getIperf3Servers } from "@/lib/iperf3/queries";
import { peeringdbNetwork } from "@/lib/network";
import { getBrowseSummary, getCountries, getServerPage } from "@/lib/speedtest/queries";

// Accepts /asn/3320 and /asn/AS3320 (redirected to the bare number).
function parseAsn(value: string) {
  const match = /^(?:as)?(\d{1,10})$/i.exec(value);
  const asn = Number(match?.[1]);
  return match && asn > 0 && asn <= 2147483647 ? asn : null;
}

// Shared by generateMetadata and the page (React cache: one set of queries per request).
const inScope = cache((asn: number) => Promise.all([getBrowseSummary({ asn }), getIperf3Servers({ asn }), getProbePage({ asn })]));

export async function generateMetadata({ params }: { params: Promise<{ asn: string }> }): Promise<Metadata> {
  const asn = parseAsn((await params).asn);
  if (!asn) return {};
  const [summary, iperf3, probePage] = await inScope(asn);
  return {
    // Detail pages link the live-looked-up ASN, which may have nothing indexed yet: show the empty page, but keep it out of the index.
    ...(!summary && !iperf3.length && !probePage.total && { robots: { index: false, follow: true } }),
    title: `AS${asn} speedtest & iperf3 servers`,
    description: `Ookla speedtest servers, public iperf3 servers and RIPE Atlas probes on network AS${asn}: live health, uptime, countries and sponsors. Run a traceroute from inside AS${asn}.`,
    alternates: { canonical: `/asn/${asn}` },
  };
}

export default async function AsnPage({ params }: { params: Promise<{ asn: string }> }) {
  const { asn: raw } = await params;
  const asn = parseAsn(raw);
  if (!asn) notFound();
  if (raw !== String(asn)) redirect(`/asn/${asn}`);
  const [[summary, iperf3, probePage], initial, countries, connected, peeringdb] = await Promise.all([
    inScope(asn),
    getServerPage({ asn }),
    getCountries(),
    getProbePage({ asn, status: "connected" }),
    peeringdbNetwork(asn).catch(() => null),
  ]);

  // Probe-only networks have no stored name: ask Team Cymru (cached), like the probe page does.
  const name = summary?.asns[0]?.name ?? iperf3.find((server) => server.asnName)?.asnName ?? (await getAsName(asn).catch(() => null));

  return (
    <BrowsePage
      eyebrow="Network"
      title={`AS${asn}`}
      subtitle={name ?? undefined}
      summary={summary}
      show={["countries", "sponsors"]}
      initial={initial}
      scope={{ asn: String(asn) }}
      countries={countries}
      iperf3={iperf3}
      probes={{ page: probePage, connected: connected.total, listHref: `/probes?search=AS${asn}`, traceHref: `/trace?type=asn&value=${asn}` }}
      actions={[
        { href: `/discover?search=AS${asn}`, label: "View on map" },
        { href: `https://bgp.tools/as/${asn}`, label: "Routing on bgp.tools" },
        { href: `https://www.peeringdb.com/asn/${asn}`, label: "PeeringDB" },
        ...(peeringdb?.lookingGlass ? [{ href: peeringdb.lookingGlass, label: "Looking glass" }] : []),
      ]}
    />
  );
}
