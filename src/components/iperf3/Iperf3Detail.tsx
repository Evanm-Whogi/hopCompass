import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import CommandTabs, { type CommandTab } from "@/components/CommandTabs";
import CopyField from "@/components/CopyField";
import { BadgeCard, DailyBars, DetailHeader, DailyLegend, EventList, NetworkDetails, Rows, Status, title, TraceButton } from "@/components/detail";
import FeedLink from "@/components/FeedLink";
import WatchButton from "@/components/WatchButton";
import LiveGlobe from "@/components/LiveGlobe";
import { portLabel, portsToCheck } from "@/lib/iperf3/parse";
import type { getIperf3DailyHealth, getIperf3Events, Iperf3Server } from "@/lib/iperf3/queries";
import { asnHref, countryHref, iperf3Href } from "@/lib/links";
import { formatDate, formatNumber, formatTime } from "@/lib/format";

const stateLabel = { ready: "Ready", busy: "Busy (in a test)", closed: "No iperf3 answer", unreachable: "Unreachable" };

function commandTabs(server: Iperf3Server): CommandTab[] {
  const { host, portMin } = server;
  const flags = server.options?.split(",") ?? [];
  const range = server.portMin === server.portMax ? "" : ` Ports ${portLabel(server)} each run their own daemon: if one is busy, try the next.`;
  return [
    {
      label: "iperf3",
      description: `Each daemon takes one test at a time, so "server is busy" means try again shortly or use another port.${range}`,
      commands: [
        { label: "Download (server sends to you)", value: `iperf3 -c ${host} -p ${portMin} -R` },
        { label: "Upload", value: `iperf3 -c ${host} -p ${portMin}` },
        { label: "Download, 4 parallel streams, 20 s", value: `iperf3 -c ${host} -p ${portMin} -R -P 4 -t 20` },
        ...(flags.includes("-u") ? [{ label: "UDP at 100 Mbit/s (jitter and loss)", value: `iperf3 -c ${host} -p ${portMin} -u -b 100M -R` }] : []),
        ...(flags.includes("-6") ? [{ label: "Over IPv6", value: `iperf3 -c ${host} -p ${portMin} -6 -R` }] : []),
      ],
    },
    { label: "ping", description: "ICMP echo round-trip time from your machine (some hosts drop ICMP).", commands: [{ value: `ping -c 10 ${host}` }] },
    {
      label: "mtr",
      description: "Combined traceroute and ping: per-hop loss and latency with AS numbers.",
      commands: [{ value: `mtr -rwz -c 20 ${host}` }, { label: "Over TCP to the iperf3 port", value: `mtr -rwz -T -P ${portMin} -c 20 ${host}` }],
    },
  ];
}

export default function Iperf3Detail({
  server,
  events,
  checks,
  markers,
}: {
  server: Iperf3Server;
  markers: { lat: number; lng: number }[];
  events: Awaited<ReturnType<typeof getIperf3Events>>;
  checks: Awaited<ReturnType<typeof getIperf3DailyHealth>>;
}) {
  const coordinates = server.latitude !== null && server.longitude !== null ? { lat: server.latitude, lng: server.longitude } : null;
  const stats: [string, ReactNode, string][] = [
    ["30-day uptime", server.uptime30d === null ? "—" : `${server.uptime30d.toFixed(1)}%`, "Handshakes answered"],
    ["Last result", checks.latest ? stateLabel[checks.latest.state] : "—", checks.latest ? `Port ${checks.latest.port}` : "Not checked yet"],
    ["Connect time", checks.windows[1].p50 === null ? "—" : `${checks.windows[1].p50} ms`, "TCP, from our monitor, 7 days"],
    ["Checks passed", `${formatNumber(checks.passed)}/${formatNumber(checks.total)}`, "Last 30 days"],
    ["Capacity", server.capacity ? `${server.capacity} Gbit/s` : "—", "As listed by the operator"],
    ["Last seen", checks.lastSeen ? formatTime(checks.lastSeen) : "—", "Last answered handshake"],
  ];

  return (
    <div className="container mx-auto space-y-6">
      <DetailHeader
        badge={`IPERF3 #${server.id}`}
        stats={stats}
        pills={
          <>
            <Status health={server.health} />
            <WatchButton service="iperf3" id={server.id} />
            {server.retiredAt && <span className="rounded-full border border-borders px-3 py-1 text-xs text-muted">Removed from the list {formatDate(server.retiredAt)}</span>}
          </>
        }

        heading={<h1 className="mt-4 break-all font-mono text-2xl font-semibold tracking-tight md:text-3xl">{server.host}</h1>}

        subtitle={
          <>
            {server.provider ?? "Unknown provider"}
            {server.city && ` · ${server.city}`}
            {server.countryCode && (
              <>
                ,{" "}
                <Link href={countryHref(server.countryCode)} className="hover:underline">
                  {server.country}
                </Link>
              </>
            )}
          </>
        }

        actions={
          <div className="flex flex-wrap items-center gap-3">
            <CopyField value={`iperf3 -c ${server.host} -p ${server.portMin} -R`} label="iperf3 command" host />
            <TraceButton host={server.host} port={server.portMin} />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card header={title("Commands")}>
          <CommandTabs tabs={commandTabs(server)} />
        </Card>
        <div className="space-y-6">
          <Card header={title("Location")}>
            <LiveGlobe markers={markers} focus={coordinates ? { ...coordinates, health: server.health } : undefined} className="mx-auto w-full max-w-64" />
            <Rows
              rows={[
                ["Coordinates", coordinates ? `${coordinates.lat.toFixed(3)}, ${coordinates.lng.toFixed(3)} (city)` : "Unavailable"],
                [
                  "Network",
                  server.asn ? (
                    <Link key="asn" href={asnHref(server.asn)} className="hover:underline">
                      AS{server.asn}
                      {server.asnName ? ` · ${server.asnName}` : ""}
                    </Link>
                  ) : (
                    "Unknown"
                  ),
                ],
                ["Source", server.source === "list" ? "Public iperf3 list" : "Found on a speedtest host"],
              ]}
            />
          </Card>
          <BadgeCard badgePath={`/api/iperf3/badge/${server.id}`} pagePath={iperf3Href(server.id)} alt="iperf3 server status" noun="server" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card header={title("Health checks")} footer={<DailyLegend note="iperf3 handshakes from this app, one bar per UTC day. Ready or busy counts as passed." />}>
          <DailyBars days={checks.days} label="Daily iperf3 check results for the last 30 days" />
          <Rows
            rows={[
              ["Last checked", server.lastCheckedAt ? formatTime(server.lastCheckedAt) : "Never"],
              ["Ports", `${portLabel(server)}/tcp (checks try ${portsToCheck(server.portMin, server.portMax).join(", ")})`],
              ["Client options", server.options ?? "Not listed"],
              ["IPv4", server.ipv4Address ?? "—"],
              ["IPv6", server.ipv6Address ?? "—"],
              ["First added", formatDate(server.firstSeenAt)],
            ]}
          />
          <h3 className="mt-5 mb-3 flex items-center justify-between gap-3 text-sm font-semibold">
            Status changes
            <span className="flex gap-2 font-normal">
              <FeedLink href={`/feed?iperf3=${server.id}`} label="Subscribe" title="Atom feed for this server" />
              {server.countryCode && <FeedLink href={`/feed?country=${server.countryCode}`} label={`${server.countryCode} feed`} title={`Atom feed for all ${server.countryCode} servers`} />}
            </span>
          </h3>
          <EventList events={events} />
        </Card>
        <Card
          header={title("Network")}
          footer={
            <p className="text-xs text-muted">
              PTR from DNS, origin and prefixes from Team Cymru, routing from RIPEstat, looking glass and route server from PeeringDB. Describes the server&apos;s network, not this app&apos;s path to
              it.
            </p>
          }
        >
          <Suspense fallback={<p className="text-sm text-muted">Looking up network…</p>}>
            <NetworkDetails host={`${server.host}:${server.portMin}`} />
          </Suspense>
        </Card>
      </div>
    </div>
  );
}
