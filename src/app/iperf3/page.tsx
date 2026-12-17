export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import Link from "next/link";
import { BrowseHeader, type Tile } from "@/components/BrowsePage";
import Card from "@/components/Card";
import Iperf3Table from "@/components/iperf3/Iperf3Table";
import RankedList from "@/components/RankedList";
import { getIperf3Servers, summarizeIperf3 } from "@/lib/iperf3/queries";
import { asnHref, countryHref } from "@/lib/links";

export const metadata: Metadata = {
  title: "Public iperf3 servers list",
  description: "Public iperf3 servers worldwide for bandwidth testing, with live health from iperf3 handshakes, ports, countries, networks and ready-to-run iperf3 commands.",
  alternates: { canonical: "/iperf3" },
};

const link = "hover:underline focus-visible:outline-2 focus-visible:outline-accent";

export default async function Iperf3Page() {
  const servers = await getIperf3Servers();
  const summary = summarizeIperf3(servers);
  const countries = [...new Set(servers.flatMap((server) => server.country ?? []))].sort();
  const tiles: Tile[] = [
    ["Servers", summary.total, undefined],
    ["Healthy", summary.health.online, "online"],
    ["Degraded", summary.health.degraded, "degraded"],
    ["Unreachable", summary.health.offline, "offline"],
    ["Not checked", summary.health.notChecked, null],
  ];
  const subtitle = (
    <>
      Public iperf3 servers from the{" "}
      <a href="https://iperf3serverlist.net" className="text-accent hover:underline" rel="noopener noreferrer" target="_blank">
        iperf3serverlist.net
      </a>{" "}
      list, plus speedtest hosts found running iperf3 on port 5201. Health comes from an iperf3 handshake every 15 minutes: ready or busy counts as healthy. Each daemon runs one test at a time.
    </>
  );

  return (
    <div className="space-y-8 py-8">
      <div className="container mx-auto space-y-6">
        <BrowseHeader eyebrow="iperf3" title="Public iperf3 servers" subtitle={subtitle} tiles={tiles} actions={[{ href: "/discover?services=iperf3", label: "View on map" }]} />
        <div className="grid gap-6 lg:grid-cols-3">
          <Card header={<h2 className="text-lg font-semibold">Countries</h2>}>
            <RankedList
              rows={summary.countries.map((row) => ({
                label: (
                  <Link href={countryHref(row.code)} className={link}>
                    {row.name}
                  </Link>
                ),
                value: row.total,
              }))}
            />
          </Card>
          <Card header={<h2 className="text-lg font-semibold">Providers</h2>}>
            <RankedList rows={summary.providers.map((row) => ({ label: row.name, value: row.total }))} />
          </Card>
          <Card header={<h2 className="text-lg font-semibold">Networks</h2>}>
            <RankedList
              rows={summary.asns.map((row) => ({
                label: (
                  <Link href={asnHref(row.asn)} className={link}>
                    AS{row.asn}
                    {row.name && <span className="text-muted"> · {row.name}</span>}
                  </Link>
                ),
                value: row.total,
              }))}
            />
          </Card>
        </div>
      </div>
      <Iperf3Table servers={servers} countries={countries} />
    </div>
  );
}
