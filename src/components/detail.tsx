import type { ReactNode } from "react";
import Link from "next/link";
import CopyField from "@/components/CopyField";
import HealthIcon from "@/components/HealthIcon";
import Card from "@/components/Card";
import type { Health } from "@/lib/discover";
import { requireEnv } from "@/lib/env";
import { asnHref } from "@/lib/links";
import { getNetwork } from "@/lib/network";
import { formatDate, formatNumber } from "@/lib/format";

// Building blocks shared by every service's detail page (speedtest, iperf3, Atlas probes).

const healthStyle = {
  online: "border-green-500/30 bg-green-500/10 text-green-400",
  degraded: "border-yellow-500/30 bg-yellow-500/10 text-yellow-400",
  offline: "border-red-500/30 bg-red-500/10 text-red-400",
};

// Day bars differ in fill and height as well as color: solid full = all passed, striped = mixed, short = all failed, outline = no data.
const dayStyle = {
  online: "h-8 bg-green-500",
  degraded: "h-8 bg-yellow-500 bg-[repeating-linear-gradient(135deg,transparent_0_3px,rgb(0_0_0/0.35)_3px_5px)]",
  offline: "h-3 bg-red-500",
  none: "h-8 border border-borders",
};

export const title = (text: string) => <h2 className="text-lg font-semibold">{text}</h2>;

type Stat = [label: string, value: ReactNode, note: string];

// The header card of every detail page: id badge and status pills, the heading, actions on the right, and six stats.
export function DetailHeader({ badge, pills, heading, subtitle, actions, stats }: { badge: string; pills: ReactNode; heading: ReactNode; subtitle: ReactNode; actions: ReactNode; stats: Stat[] }) {
  return (
    <header className="overflow-hidden rounded-xl border border-borders bg-foreground">
      <div className="flex flex-wrap items-end justify-between gap-5 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-xs font-semibold text-accent">{badge}</span>
            {pills}
          </div>
          {heading}
          <p className="mt-2 text-muted">{subtitle}</p>
        </div>
        {actions}
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-borders bg-borders md:grid-cols-3 xl:grid-cols-6">
        {stats.map(([label, value, note]) => (
          <div key={label} className="bg-foreground px-5 py-4">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 truncate text-xl font-semibold tabular-nums">{value}</dd>
            <dd className="mt-1 text-xs text-muted">{note}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

// Opens /trace prefilled with a TCP traceroute to the service port: the path to the service itself, which ICMP filters don't hide.
export function TraceButton({ host, port }: { host: string; port: number }) {
  return (
    <Link
      href={`/trace?${new URLSearchParams({ target: host, protocol: "TCP", port: String(port) })}`}
      className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent/90"
    >
      Trace to this server
    </Link>
  );
}

// badgePath is the badge endpoint (/api/<service>/badge/<id>), pagePath the page it links back to.
export function BadgeCard({ badgePath, pagePath, alt, noun }: { badgePath: string; pagePath: string; alt: string; noun: string }) {
  const siteUrl = requireEnv("SITE_URL");
  const badgeUrl = `${siteUrl}${badgePath}`,
    pageUrl = `${siteUrl}${pagePath}`;

  return (
    <Card header={title("Status badge")}>
      <p className="mb-3 text-sm text-muted">Show this {noun}&apos;s live status on your site. Updates every 5 minutes.</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- dynamic SVG badge, nothing for next/image to optimize */}
      <img src={badgePath} alt={alt} height={20} className="mb-4 h-5" />
      <div className="space-y-3">
        <div>
          <p className="mb-1 text-xs text-muted">Markdown</p>
          <CopyField value={`[![${alt}](${badgeUrl})](${pageUrl})`} label="Markdown badge" />
        </div>
        <div>
          <p className="mb-1 text-xs text-muted">HTML</p>
          <CopyField value={`<a href="${pageUrl}"><img src="${badgeUrl}" alt="${alt}"></a>`} label="HTML badge" />
        </div>
      </div>
    </Card>
  );
}

export function Status({ health }: { health: Health }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold capitalize ${health ? healthStyle[health] : "border-borders bg-foreground text-muted"}`}>
      <HealthIcon health={health} />
      {health ?? "Not checked"}
    </span>
  );
}

export function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-borders text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted">{label}</dt>
          <dd className="min-w-0 truncate text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Day = { date: string; passed: number; total: number; status: Health };

// 30 UTC-day bars; color, fill and height all differ so they read without color.
export function DailyBars({ days, label = "Daily check results for the last 30 days" }: { days: Day[]; label?: string }) {
  return (
    <>
      <div role="list" aria-label={label} className="flex h-8 items-end gap-0.5">
        {days.map((day) => (
          <span
            key={day.date}
            role="listitem"
            aria-label={`${day.date}: ${day.status ?? "not checked"}${day.total ? `, ${day.passed} of ${day.total} checks passed` : ""}`}
            title={`${day.date}: ${day.status ?? "not checked"}`}
            className={`min-w-0 flex-1 rounded-sm ${dayStyle[day.status ?? "none"]}`}
          />
        ))}
      </div>
      <div className="mt-2 mb-4 flex justify-between text-xs text-muted">
        <span>30 days ago</span>
        <span>Today</span>
      </div>
    </>
  );
}

export function DailyLegend({ note }: { note: ReactNode }) {
  return (
    <div className="text-xs text-muted">
      <p>{note}</p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {(
          [
            ["online", "All passed"],
            ["degraded", "Some failed"],
            ["offline", "All failed"],
            ["none", "No checks"],
          ] as const
        ).map(([key, label]) => (
          <li key={key} className="flex items-end gap-1.5">
            <span className={`block w-2 rounded-sm ${dayStyle[key].replace("h-8", "h-3.5").replace("h-3 ", "h-1.5 ")}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EventList({ events, empty = "No checks recorded yet." }: { events: { id: number; occurredAt: Date; health: Health; note: string }[]; empty?: string }) {
  return events.length ? (
    <ol className="space-y-3">
      {events.map((event) => (
        <li key={event.id}>
          <p className="text-sm">{event.note}</p>
          <p className="mt-0.5 text-xs text-muted">
            {formatDate(event.occurredAt)} · <span className="capitalize">{event.health ?? "Unknown"}</span>
          </p>
        </li>
      ))}
    </ol>
  ) : (
    <p className="text-sm text-muted">{empty}</p>
  );
}

const registries: Record<string, string> = { ripencc: "RIPE NCC", arin: "ARIN", apnic: "APNIC", lacnic: "LACNIC", afrinic: "AFRINIC" };

export const externalLink = (href: string, label: string) => (
  <a key={href} href={href} className="text-accent hover:underline" rel="noopener noreferrer nofollow" target="_blank">
    {label}
  </a>
);

const asLink = (asn: number) => (
  <a key={asn} href={`https://bgp.tools/as/${asn}`} className="text-accent hover:underline" rel="noopener noreferrer nofollow" target="_blank">
    AS{asn}
  </a>
);

// Streams in like the endpoint probe: DNS (PTR, Team Cymru) and RIPEstat lookups, cached in Postgres (see lookupCache.ts).
export async function NetworkDetails({ host }: { host: string }) {
  const network = await getNetwork(host);
  if (!network) return <p className="text-sm text-muted">The hostname did not resolve to a public address.</p>;
  const origin = network.origin4 ?? network.origin6;
  const upstreams = network.upstreams?.slice(0, 4);

  return (
    <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
      <Rows
        rows={[
          ["Reverse DNS (IPv4)", network.ipv4 ? (network.ptr4 ?? "No PTR record") : "No IPv4 address"],
          ["Reverse DNS (IPv6)", network.ipv6 ? (network.ptr6 ?? "No PTR record") : "No IPv6 address"],
          ["IPv4 prefix", network.origin4?.prefix ?? "—"],
          ["IPv6 prefix", network.origin6?.prefix ?? "—"],
          ["Registry", origin ? [registries[origin.registry] ?? origin.registry.toUpperCase(), origin.country, origin.allocated && `allocated ${origin.allocated}`].filter(Boolean).join(" · ") : "—"],
        ]}
      />
      <Rows
        rows={[
          [
            "Origin ASN",
            origin ? (
              <span key="origin">
                <Link href={asnHref(origin.asn)} className="text-accent hover:underline">
                  Servers on AS{origin.asn}
                </Link>{" "}
                · {asLink(origin.asn)}
              </span>
            ) : (
              "Unknown"
            ),
          ],
          [
            "Operator",
            <span key="operator" title={network.operator ?? undefined}>
              {network.operator ?? "Unknown"}
            </span>,
          ],
          ["BGP visibility", network.visibility ? `${network.visibility.seeing} of ${network.visibility.total} RIS peers` : "—"],
          ["Announces", network.announced ? `${formatNumber(network.announced.v4)} IPv4 · ${formatNumber(network.announced.v6)} IPv6 prefixes` : "—"],
          [
            "Upstreams & peers",
            upstreams?.length ? (
              <span key="upstreams" title="Neighbours seen before the origin in AS paths, strongest first">
                {upstreams.flatMap((asn, index) => (index ? [", ", asLink(asn)] : [asLink(asn)]))}
                {network.upstreams!.length > upstreams.length && <span className="text-muted"> +{network.upstreams!.length - upstreams.length}</span>}
              </span>
            ) : (
              "—"
            ),
          ],
          ["Looking glass", network.peeringdb?.lookingGlass ? externalLink(network.peeringdb.lookingGlass, new URL(network.peeringdb.lookingGlass).host) : "None listed"],
          ["Route server", network.peeringdb?.routeServer ? externalLink(network.peeringdb.routeServer, new URL(network.peeringdb.routeServer).host) : "None listed"],
        ]}
      />
    </div>
  );
}
