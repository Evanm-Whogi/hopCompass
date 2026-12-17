import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import FeedLink from "@/components/FeedLink";
import CommandTabs, { type CommandTab } from "@/components/CommandTabs";
import BrowserLatency from "@/components/speedtest/BrowserLatency";
import CopyField from "@/components/CopyField";
import LiveGlobe from "@/components/LiveGlobe";
import ViewCount from "@/components/speedtest/ViewCount";
import type { speedtestEvents } from "@/db/schema";
import { regions } from "@/lib/insights";
import { BadgeCard, DailyBars, DetailHeader, DailyLegend, EventList, NetworkDetails, Rows, Status, title, TraceButton } from "@/components/detail";
import { getInspection, type getDailyHealth, type getNearbyServers, type ServerDetail } from "@/lib/speedtest/queries";
import HealthIcon from "@/components/HealthIcon";
import { asnHref, countryHref, sponsorHref, speedtestHref } from "@/lib/links";
import WatchButton from "@/components/WatchButton";
import { SITE_NAME } from "@/lib/site";
import { formatDate, formatNumber, formatTime } from "@/lib/format";

type Inspection = Awaited<ReturnType<typeof getInspection>>;

// Renders from the live endpoint probe; streams in behind a placeholder so the page never waits on a slow host.
function Inspect({ host, children }: { host: string | null; children: (inspection: Inspection) => ReactNode }) {
  if (!host) return children(null);

  return (
    <Suspense fallback={<span className="text-muted">…</span>}>
      <Inspected host={host}>{children}</Inspected>
    </Suspense>
  );
}

async function Inspected({ host, children }: { host: string; children: (inspection: Inspection) => ReactNode }) {
  return children(await getInspection(host));
}

function commandTabs(server: ServerDetail, siteUrl: string): CommandTab[] {
  const tabs: CommandTab[] = [
    {
      label: "SpeedTest CLI",
      description: "Ookla's official CLI runs a full download/upload test against this server by ID.",
      commands: [
        { label: "Ookla CLI", value: `speedtest --server-id=${server.id}` },
        { label: "JSON output", value: `speedtest --server-id=${server.id} --format=json` },
        { label: "Python speedtest-cli (only IDs in its own list; check with --list)", value: `speedtest-cli --secure --server ${server.id}` },
      ],
    },
    {
      label: `${SITE_NAME} API`,
      description: "This site's public JSON and badge endpoints for this server.",
      commands: [
        { label: "Server lookup (city, country)", value: `curl ${siteUrl}/api/speedtest/servers/${server.id}` },
        { label: "Directory search (full listing row with health)", value: `curl "${siteUrl}/api/speedtest/servers?search=${server.id}"` },
        { label: "Status badge (SVG)", value: `curl ${siteUrl}/api/speedtest/badge/${server.id}` },
      ],
    },
  ];
  if (!server.host) return tabs;
  const [name, port] = server.host.split(":");
  return [
    ...tabs,
    { label: "ping", description: "ICMP echo round-trip time from your machine (some hosts drop ICMP).", commands: [{ value: `ping -c 10 ${name}` }] },
    {
      label: "mtr",
      description: "Combined traceroute and ping: per-hop loss and latency with AS numbers.",
      commands: [{ value: `mtr -rwz -c 20 ${name}` }, { label: "Over TCP to the server port", value: `mtr -rwz -T -P ${port} -c 20 ${name}` }],
    },
    {
      label: "traceroute",
      description: "Lists every router hop between you and the server.",
      commands: [{ value: `traceroute ${name}` }, { label: "TCP to the server port (needs root)", value: `sudo traceroute -T -p ${port} ${name}` }],
    },
    {
      label: "netcat",
      description: "Checks the port is open and reads the server's HELLO banner.",
      commands: [{ value: `nc -vz ${name} ${port}` }, { label: "Read the banner", value: `printf 'HI\\n' | nc -w 3 ${name} ${port}` }],
    },
  ];
}

export default function SpeedtestDetail({
  server,
  activity,
  checks,
  nearby,
  sameHost,
  siteUrl,
  markers,
}: {
  markers: { lat: number; lng: number }[];
  server: ServerDetail;
  activity: (typeof speedtestEvents.$inferSelect)[];
  checks: Awaited<ReturnType<typeof getDailyHealth>>;
  nearby: Awaited<ReturnType<typeof getNearbyServers>>;
  sameHost: number;
  siteUrl: string;
}) {
  const coordinates = server.latitude !== null && server.longitude !== null ? { lat: server.latitude, lng: server.longitude } : null;
  const region = Object.values(regions).find((item) => item.codes.split(" ").includes(server.countryCode))?.label ?? "Unknown";
  // shortcut: the feed has no sponsor URL, so this guesses the hostname's parent domain; store a real URL if the feed adds one.
  const hostname = server.host?.split(":")[0];
  const sponsorSite = hostname && (/\..+\./.test(hostname) ? hostname.replace(/^[^.]+\./, "") : hostname);
  const stats: [string, ReactNode, string][] = [
    ["30-day uptime", server.uptime30d === null ? "—" : `${server.uptime30d.toFixed(1)}%`, "Successful checks"],
    ["Monitor RTT", checks.windows[1].p50 === null ? "—" : `${checks.windows[1].p50} ms`, "From our monitor, 7 days"],
    ["Jitter", checks.jitter === null ? "—" : `${checks.jitter} ms`, "From our monitor, 30 days"],
    ["Checks passed", `${formatNumber(checks.passed)}/${formatNumber(checks.total)}`, "Last 30 days"],
    [
      "Server version",
      <Inspect key="version" host={server.host}>
        {(inspection) => inspection?.version ?? server.version ?? "—"}
      </Inspect>,
      "From HELLO banner",
    ],
    ["Last seen", checks.lastSeen ? formatTime(checks.lastSeen) : "—", "Last passed check"],
  ];

  const hasLatency = Boolean(server.tls && server.host);
  const network = (
    <Card
      header={title("Network")}
      footer={
        <p className="text-xs text-muted">
          PTR from DNS, origin and prefixes from Team Cymru, routing from RIPEstat (RIPE RIS collectors), looking glass and route server as listed by the operator in PeeringDB. Cached: routing daily,
          origins, neighbours and PeeringDB weekly. Describes the server&apos;s network, not this app&apos;s path to it.
        </p>
      }
    >
      {server.host ? (
        <Suspense fallback={<p className="text-sm text-muted">Looking up network…</p>}>
          <NetworkDetails host={server.host} />
        </Suspense>
      ) : (
        <p className="text-sm text-muted">No hostname in the feed for this server.</p>
      )}
    </Card>
  );

  return (
    <div className="container mx-auto space-y-6">
      <DetailHeader
        badge={`SERVER #${server.id}`}
        stats={stats}
        pills={
          <>
            <Status health={server.health} />
            <WatchButton id={server.id} />
            <span className="text-xs text-muted">
              <ViewCount serverId={server.id} /> views
            </span>
          </>
        }

        heading={
          <h1 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">
            <Link href={sponsorHref(server.sponsor)} className="hover:underline">
              {server.sponsor}
            </Link>
          </h1>
        }

        subtitle={
          <>
            {server.city},{" "}
            <Link href={countryHref(server.countryCode)} className="hover:underline">
              {server.country}
            </Link>
          </>
        }

        actions={
          server.host && (
            <div className="flex flex-wrap items-center gap-3">
              <CopyField value={server.host} label="server host" host />
              <TraceButton host={server.host.split(":")[0]} port={Number(server.host.split(":")[1]) || 8080} />
            </div>
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card header={title("Commands")}>
          <CommandTabs tabs={commandTabs(server, siteUrl)} />
        </Card>
        <Card
          header={
            <div className="flex items-center justify-between gap-3">
              {title("Location")}
              <Link
                href={`/discover?search=${encodeURIComponent(server.host?.split(":")[0] ?? server.sponsor)}`}
                className="rounded border border-borders px-3 py-1.5 text-xs font-medium hover:border-accent hover:text-accent"
              >
                Open in explore
              </Link>
            </div>
          }
        >
          <LiveGlobe markers={markers} focus={coordinates ? { ...coordinates, health: server.health } : undefined} className="mx-auto w-full max-w-64" />
          <Rows
            rows={[
              ["Coordinates", coordinates ? `${coordinates.lat.toFixed(3)}, ${coordinates.lng.toFixed(3)} (city)` : "Unavailable"],
              ["Region", region],
              [
                "Network",
                <Inspect key="asn" host={server.host}>
                  {(inspection) =>
                    inspection?.asn ? (
                      <Link href={asnHref(inspection.asn.asn)} className="hover:underline">
                        AS{inspection.asn.asn}
                        {inspection.asn.name ? ` · ${inspection.asn.name}` : ""}
                      </Link>
                    ) : (
                      "Unknown"
                    )
                  }
                </Inspect>,
              ],
              ["Same host", sameHost ? `${sameHost} other server${sameHost === 1 ? "" : "s"}` : "None"],
            ]}
          />
        </Card>
      </div>

      {/* Without TLS the browser can't measure, so network takes the latency card's place beside health checks. */}
      <div className={`grid gap-6 ${hasLatency ? "lg:grid-cols-[minmax(0,1fr)_380px]" : "lg:grid-cols-2"}`}>
        {hasLatency && server.host && (
          <Card
            header={title("Your latency")}
            footer={
              <p className="text-xs text-muted">
                Stability from our monitor (TCP connect, p50): {checks.windows.map(({ label, p50 }) => `${label} ${p50 === null ? "no data" : `${p50} ms`}`).join(" · ")}
                {checks.jitter !== null && ` · jitter ${checks.jitter} ms`}. The monitor runs in one datacenter, so watch these for changes, not for the latency you will see.
              </p>
            }
          >
            <BrowserLatency
              id={server.id}
              host={server.host}
              peers={nearby.flatMap((item) => (item.tls && item.host && item.health !== "offline" ? [{ id: item.id, sponsor: item.sponsor, host: item.host }] : []))}
            />
          </Card>
        )}
        <Card header={title("Health checks")} footer={<DailyLegend note="TCP connect checks from this app, one bar per UTC day." />}>
          <DailyBars days={checks.days} />
          <Rows
            rows={[
              ["Last checked", server.lastCheckedAt ? formatTime(server.lastCheckedAt) : "Never"],
              ["IPv4 reachable", server.ipv4 === null ? "Not checked" : server.ipv4 ? "Yes" : "No"],
              ["IPv6 reachable", server.ipv6 === null ? "Not checked" : server.ipv6 ? "Yes" : "No"],
              ["First added", formatDate(server.firstSeenAt)],
            ]}
          />
          <h3 className="mt-5 mb-3 flex items-center justify-between gap-3 text-sm font-semibold">
            Status changes
            <span className="flex gap-2 font-normal">
              <FeedLink href={`/feed?server=${server.id}`} label="Subscribe" title="Atom feed for this server" />
              <FeedLink href={`/feed?country=${server.countryCode}`} label={`${server.countryCode} feed`} title={`Atom feed for all ${server.countryCode} servers`} />
            </span>
          </h3>
          <EventList events={activity} />
        </Card>
        {!hasLatency && network}
      </div>

      {hasLatency && network}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card header={title("Endpoint details")} footer={<p className="text-xs text-muted">Banner, certificate and ASN come from a live probe, cached for 6 hours.</p>}>
          <Inspect host={server.host}>
            {(inspection) => (
              <Rows
                rows={[
                  ["Hostname", server.host?.split(":")[0] ?? "Unavailable"],
                  ["IPv4", inspection?.ipv4 ?? server.ipv4Address ?? "—"],
                  ["IPv6", inspection?.ipv6 ?? server.ipv6Address ?? "—"],
                  ["ASN", inspection?.asn ? `AS${inspection.asn.asn}` : "—"],
                  ["Ports", server.host ? `${server.host.split(":")[1]}/tcp` : "—"],
                  [
                    "Banner",
                    inspection?.banner ? (
                      <code className="text-xs" title={inspection.banner}>
                        {inspection.banner}
                      </code>
                    ) : (
                      "—"
                    ),
                  ],
                  [
                    "TLS cert",
                    inspection?.certificate ? (
                      <span
                        title={`${inspection.certificate.subject}, issued by ${inspection.certificate.issuer}, expires ${inspection.certificate.validTo}${inspection.certificate.error ? ` (${inspection.certificate.error})` : ""}`}
                      >
                        {inspection.certificate.valid ? "Valid" : "Invalid"} · {inspection.certificate.issuer} · until {formatDate(new Date(inspection.certificate.validTo))}
                      </span>
                    ) : (
                      "None"
                    ),
                  ],
                  [
                    "Sponsor URL",
                    sponsorSite ? (
                      <a
                        key="sponsor"
                        href={`https://${sponsorSite}`}
                        title="Guessed from the hostname; the feed has no sponsor URL"
                        className="text-accent hover:underline"
                        rel="noopener noreferrer nofollow"
                        target="_blank"
                      >
                        {sponsorSite}
                      </a>
                    ) : (
                      "Unknown"
                    ),
                  ],
                  ["Country code", server.countryCode],
                ]}
              />
            )}
          </Inspect>
        </Card>

        <Card header={title("Nearby servers")}>
          {nearby.length ? (
            <ul className="divide-y divide-borders text-sm">
              {nearby.map((item) => (
                <li key={item.id} className="relative flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span role="img" aria-label={item.health ?? "not checked"}>
                    <HealthIcon health={item.health} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link href={speedtestHref(item.id)} className="block truncate font-medium after:absolute after:inset-0 hover:underline">
                      {item.sponsor}
                    </Link>
                    <span className="block truncate text-xs text-muted">
                      {item.city}, {item.country}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted">{Math.round(item.km)} km</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No located servers nearby.</p>
          )}
        </Card>

        <BadgeCard badgePath={`/api/speedtest/badge/${server.id}`} pagePath={speedtestHref(server.id)} alt="Speedtest server status" noun="server" />
      </div>
    </div>
  );
}
