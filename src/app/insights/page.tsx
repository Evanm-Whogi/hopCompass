export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import Link from "next/link";
import Card, { CardHeading as Heading } from "@/components/Card";
import ServiceEventList from "@/components/ServiceEventList";
import FeedLink from "@/components/FeedLink";
import RankedList from "@/components/RankedList";
import InsightFilters from "@/components/InsightFilters";
import { getInsights } from "@/lib/speedtest/queries";
import { parseInsightFilters, rangeStart, ranges, regionCodes, regions } from "@/lib/insights";
import HealthIcon from "@/components/HealthIcon";
import { countryHref, sponsorHref, speedtestHref } from "@/lib/links";
import { getProbeEventCount, getRecentServiceEvents, getServiceOverview } from "@/lib/overview";
import { getIperf3Servers, summarizeIperf3 } from "@/lib/iperf3/queries";
import { getProbeSummary } from "@/lib/atlas/queries";
import { CREDITS_PER_RESULT } from "@/lib/atlas/trace";
import { formatNumber as n } from "@/lib/format";

export const metadata: Metadata = {
  title: "Global network monitoring insights",
  description: "Global network monitoring statistics across speedtest servers, iperf3 servers, RIPE Atlas probes and traceroutes: growth, uptime, outages and coverage by country.",
  alternates: { canonical: "/insights" },
};

// Validated categorical pair (blue / orange) for light and dark surfaces.
const ADDED = "bg-[#338ced] in-data-[theme=light]:bg-[#257de0]";
const RETIRED = "bg-[#e76624] in-data-[theme=light]:bg-[#f47230]";

const km = (value: number | null) => (value === null ? "—" : `${n(Math.round(value))} km`);
const percent = (part: number, total: number) => (total ? `${((100 * part) / total).toFixed(1)}%` : "—");

function SectionTitle({ title, note }: { title: string; note: string }) {
  return (
    <div className="pt-4">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted">{note}</p>
    </div>
  );
}

type Counts = { total: number; online: number; degraded: number; offline: number; notChecked: number };
const healthBar = [
  ["online", "bg-green-500"],
  ["degraded", "bg-yellow-500"],
  ["offline", "bg-red-500"],
  ["notChecked", "bg-muted/50"],
] as const;

function ServiceCard({ title, href, counts, online, note }: { title: string; href: string; counts: Counts; online: string; note: string }) {
  return (
    <Card
      header={<Heading title={title} note={note} />}
      footer={
        <Link href={href} className="text-xs text-muted hover:text-primary hover:underline">
          Browse {title.toLowerCase()} →
        </Link>
      }
    >
      <p className="text-3xl font-semibold tabular-nums">{n(counts.total)}</p>
      <div
        className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full bg-background"
        role="img"
        aria-label={`${n(counts.online)} ${online}, ${n(counts.degraded)} degraded, ${n(counts.offline)} down, ${n(counts.notChecked)} not checked`}
      >
        {healthBar.map(([key, bar]) => counts[key] > 0 && <div key={key} className={bar} style={{ width: `${(100 * counts[key]) / Math.max(1, counts.total)}%` }} />)}
      </div>
      <p className="mt-2 text-sm text-muted">
        <span className="text-green-500">{percent(counts.online, counts.total)}</span> {online}
      </p>
    </Card>
  );
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ region?: string | string[]; range?: string | string[] }> }) {
  const { region, range } = parseInsightFilters(await searchParams);
  const since = rangeStart(range);
  const codes = region ? regionCodes(region) : undefined;
  const inRegion = (code: string | null) => !codes || (code !== null && codes.includes(code));
  const [data, overview, recentActivity, probeEvents, iperf3List, probeSummary] = await Promise.all([
    getInsights({ region, range }),
    getServiceOverview({ codes, since }),
    getRecentServiceEvents(8, { codes, since }),
    getProbeEventCount(since, codes),
    getIperf3Servers(),
    getProbeSummary(),
  ]);

  const iperf3 = summarizeIperf3(iperf3List.filter((server) => inRegion(server.countryCode)));
  const iperf3Scanned = iperf3List.filter((server) => inRegion(server.countryCode) && server.source === "speedtest_scan").length;
  const probeCountries = probeSummary.countries.filter((row) => inRegion(row.code)).slice(0, 8);
  const { traces } = overview;
  const rangeLabel = ranges[range].label;
  const unit = ranges[range].unit;
  const { health } = data;
  const healthRows = [
    ["Healthy", health.online, "bg-green-500", "text-green-500", "online"],
    ["Degraded", health.degraded, "bg-yellow-500", "text-yellow-500", "degraded"],
    ["Unreachable", health.offline, "bg-red-500", "text-red-500", "offline"],
    ["Not checked", health.notChecked, "bg-muted/50", "", null],
  ] as const;
  const kpis = [
    ["Servers indexed", n(data.total)],
    [`Added · ${rangeLabel}`, n(data.added)],
    [`Retired · ${rangeLabel}`, n(data.retiredInRange)],
    ["Median uptime · 30 days", data.medianUptime === null ? "—" : `${data.medianUptime.toFixed(1)}%`],
    ["Countries", n(data.countries)],
    ["IPv6 support", percent(data.ipv6, data.total)],
  ];
  const periodMax = Math.max(1, ...data.periods.flatMap((row) => [row.added, row.retired]));
  const tickEvery = Math.ceil(data.periods.length / 6);
  const periodName = unit === "week" ? "Week of" : "Day";
  const bucketMax = Math.max(1, ...data.distances.buckets.map((bucket) => bucket.count));

  return (
    <div className="container mx-auto space-y-6 py-10 [&>*:not(header)]:transition-opacity has-[[data-pending]]:[&>*:not(header)]:opacity-50">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Insights</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Every test endpoint at a glance</h1>
          <p className="mt-3 max-w-2xl text-muted">
            Health, growth and coverage across speedtest servers, iperf3 servers and RIPE Atlas probes, plus traceroutes run from this site. Speedtest and iperf3 health comes from checks made by this
            app, probe status from RIPE Atlas; locations are approximate.
          </p>
        </div>
        <InsightFilters region={region} range={range} />
      </header>
      <p className="-mt-3 text-xs text-muted">
        The range applies to servers added and retired, status changes and traceroutes. Everything else shows the current state{region && ` in ${regions[region].label}`}. Traceroutes are not filtered
        by region.
      </p>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <ServiceCard title="Speedtest servers" href="/speedtest" counts={overview.speedtest} online="healthy" note="Ookla servers, TCP checks every few hours" />
        <ServiceCard title="iperf3 servers" href="/iperf3" counts={overview.iperf3} online="ready or busy" note="iperf3 handshake every 15 minutes" />
        <ServiceCard title="Atlas probes" href="/probes" counts={overview.probe} online="connected" note={`${n(overview.probe.anchors)} anchors · status from RIPE Atlas`} />
        <Card
          header={<Heading title="Traceroutes" note={`Run from Atlas probes · last ${rangeLabel}`} />}
          footer={
            <Link href="/trace" className="text-xs text-muted hover:text-primary hover:underline">
              Run a traceroute →
            </Link>
          }
        >
          <p className="text-3xl font-semibold tabular-nums">{n(traces.inRange)}</p>
          <dl className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Probe results requested</dt>
              <dd className="tabular-nums">{n(traces.results)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">All time</dt>
              <dd className="tabular-nums">{n(traces.total)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Credits used today</dt>
              <dd className="tabular-nums">
                {n(traces.credits.spent)} <span className="text-xs text-muted">of {n(traces.credits.cap)}</span>
              </dd>
            </div>
          </dl>
        </Card>
      </div>
      <p className="-mt-3 text-xs text-muted">
        {n(overview.countries)} countries have at least one speedtest server, iperf3 server or Atlas probe
        {region && ` in ${regions[region].label}`}.
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card header={<Heading title="Top iperf3 providers" note={`${n(iperf3.total)} active servers · ${n(iperf3Scanned)} found on speedtest hosts`} />}>
          {iperf3.providers.length ? (
            <RankedList rows={iperf3.providers.map((row) => ({ label: row.name, value: row.total }))} />
          ) : (
            <p className="text-sm text-muted">No iperf3 servers{region && " in this region"} yet.</p>
          )}
        </Card>
        <Card header={<Heading title="Atlas probes by country" note={`${n(probeEvents)} probe status changes in the last ${rangeLabel}`} />}>
          {probeCountries.length ? (
            <RankedList rows={probeCountries.map((row) => ({ label: row.name, value: row.total }))} />
          ) : (
            <p className="text-sm text-muted">No probes{region && " in this region"} yet.</p>
          )}
        </Card>
        <Card header={<Heading title="Traceroute protocols" note={`Last ${rangeLabel} · ${CREDITS_PER_RESULT} Atlas credits per probe result`} />}>
          {traces.protocols.length ? (
            <RankedList rows={traces.protocols.map((row) => ({ label: row.protocol, value: row.total, detail: percent(row.total, traces.inRange) }))} />
          ) : (
            <p className="text-sm text-muted">No traceroutes in the last {rangeLabel}.</p>
          )}
        </Card>
      </div>

      <SectionTitle
        title="Speedtest servers"
        note="Growth, health and coverage of indexed Ookla servers. Health comes from TCP connection checks made by this app; locations are city-level coordinates."
      />

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-borders bg-foreground px-4 py-3">
            <dt className="text-xs uppercase tracking-wider text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card
          header={<Heading title="Servers added vs retired" note={unit === "week" ? `Per UTC week, last ${data.periods.length} weeks` : `Per UTC day, last ${rangeLabel}`} />}

          footer={
            <p className="text-xs text-muted">
              Added means first seen in the feed. Retired means missing from the latest import; the date is when it was last seen. The first import counts every server as added, so its week shows a
              large spike.
            </p>
          }
        >
          <div className="mb-4 flex gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-sm ${ADDED}`} />
              Added
            </span>
            <span className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-sm ${RETIRED}`} />
              Retired
            </span>
          </div>
          <div className={`flex h-48 items-end border-b border-borders ${data.periods.length > 20 ? "gap-px" : "gap-1 sm:gap-2"}`} aria-hidden="true">
            {data.periods.map((row) => (
              <div
                key={row.period}
                className="group relative flex h-full flex-1 items-end justify-center gap-0.5"
                title={`${periodName} ${row.period}: ${n(row.added)} added, ${n(row.retired)} retired`}
              >
                <div className={`w-1/2 max-w-4 rounded-t ${ADDED}`} style={{ height: `${(100 * row.added) / periodMax}%` }} />
                <div className={`w-1/2 max-w-4 rounded-t ${RETIRED}`} style={{ height: `${(100 * row.retired) / periodMax}%` }} />
                <span className="pointer-events-none absolute bottom-full mb-1 hidden whitespace-nowrap rounded border border-borders bg-background px-2 py-1 text-xs shadow group-hover:block">
                  {row.period}: {n(row.added)} added · {n(row.retired)} retired
                </span>
              </div>
            ))}
          </div>
          <div className={`mt-1 flex text-[10px] text-muted ${data.periods.length > 20 ? "gap-px" : "gap-1 sm:gap-2"}`} aria-hidden="true">
            {data.periods.map((row, index) => (
              <span key={row.period} className="flex-1 overflow-visible whitespace-nowrap text-center tabular-nums">
                {index % tickEvery === 0 ? row.period.slice(5) : ""}
              </span>
            ))}
          </div>
          <table className="sr-only">
            <caption>Servers added and retired per {unit}</caption>
            <thead>
              <tr>
                <th>{periodName}</th>
                <th>Added</th>
                <th>Retired</th>
              </tr>
            </thead>
            <tbody>
              {data.periods.map((row) => (
                <tr key={row.period}>
                  <td>{row.period}</td>
                  <td>{row.added}</td>
                  <td>{row.retired}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card header={<Heading title="Health right now" note="Latest TCP check per server" />}>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={healthRows.map(([label, value]) => `${label} ${value}`).join(", ")}>
            {healthRows.map(([label, value, bar]) => value > 0 && <div key={label} className={bar} style={{ width: `${(100 * value) / Math.max(1, data.total)}%` }} />)}
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-4">
            {healthRows.map(([label, value, , text, state]) => (
              <div key={label}>
                <dt className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted">
                  <HealthIcon health={state} />
                  {label}
                </dt>
                <dd className={`mt-1 text-2xl font-semibold tabular-nums ${text}`}>
                  {n(value)} <span className="text-sm font-normal text-muted">{percent(value, data.total)}</span>
                </dd>
              </div>
            ))}
          </dl>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-borders pt-4 text-sm">
            <div>
              <dt className="text-muted">Median TCP connect time · 24 h</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{data.latency?.ms == null ? "—" : `${Math.round(data.latency.ms)} ms`}</dd>
            </div>
            <div>
              <dt className="text-muted">Successful checks · 24 h</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{n(data.latency?.checks ?? 0)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card header={<Heading title="Top countries" note="By server count" />}>
          <RankedList
            rows={data.topCountries.map((row) => ({
              label: (
                <Link href={countryHref(row.countryCode)} className="hover:underline">
                  {row.country}
                </Link>
              ),
              value: row.total,
              detail: percent(row.total, data.total),
            }))}
          />
        </Card>
        <Card header={<Heading title="Top sponsoring providers" note="By servers hosted" />}>
          <RankedList
            rows={data.sponsors.map((row) => ({
              label: (
                <Link href={sponsorHref(row.sponsor)} className="hover:underline">
                  {row.sponsor}
                </Link>
              ),
              value: row.total,
              detail: `${row.countries} ${row.countries === 1 ? "country" : "countries"}`,
            }))}
          />
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          header={<Heading title="Distance to nearest server" note={`Great-circle distance from each of ${n(data.locations)} server locations to the next closest one`} />}

          footer={
            <p className="text-xs text-muted">
              Half of all server locations have another within <span className="font-semibold text-primary">{km(data.distances.median)}</span>. Distances use city-level coordinates.
            </p>
          }
        >
          <ul className="space-y-3">
            {data.distances.buckets.map((bucket) => (
              <li key={bucket.label} className="grid grid-cols-[7rem_1fr_4rem] items-center gap-3 text-sm">
                <span className="text-muted">{bucket.label}</span>
                <div className="h-2 rounded-full bg-background">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(100 * bucket.count) / bucketMax}%` }} />
                </div>
                <span className="text-right tabular-nums">{n(bucket.count)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          header={<Heading title="Coverage gaps" note="The most isolated locations: farthest from any other server" />}

          footer={
            <p className="text-xs text-muted">
              {data.singleCountries.length ? (
                <>
                  {data.singleCountries.length} {data.singleCountries.length === 1 ? "country has" : "countries have"} only one server: {data.singleCountries.join(", ")}.
                </>
              ) : (
                "Every country has more than one server."
              )}
            </p>
          }
        >
          {data.isolated.length ? (
            <ol className="divide-y divide-borders/70 text-sm">
              {data.isolated.map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
                  <Link href={speedtestHref(row.id)} className="min-w-0 truncate hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                    {row.city}, <span className="text-muted">{row.country}</span>
                    <span className="ml-2 text-xs text-muted">
                      {row.sponsor}
                      {row.serverCount > 1 && ` +${row.serverCount - 1}`}
                    </span>
                  </Link>
                  <span className="shrink-0 tabular-nums">{km(row.km)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No locations imported yet.</p>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card header={<Heading title="Server versions" note="From each server's HELLO banner" />}>
          {data.versions.length ? (
            <RankedList rows={data.versions.map((row) => ({ label: <span className="font-mono">{row.version}</span>, value: row.total }))} />
          ) : (
            <p className="text-sm text-muted">No versions recorded yet.</p>
          )}
        </Card>
        <Card header={<Heading title="TLS certificates" note="Certificate served on each server's test port" />}>
          <dl className="space-y-3 text-sm">
            {(
              [
                ["Valid TLS", data.tls],
                ["Expiring within 14 days", data.certExpiringSoon],
                ["Expired", data.certExpired],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-muted">{label}</dt>
                <dd className="tabular-nums">
                  {n(value)} <span className="text-xs text-muted">{percent(value, data.total)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card header={<Heading title="Network & data quality" />}>
          <dl className="space-y-3 text-sm">
            {(
              [
                ["IPv4 reachable", data.ipv4],
                ["IPv6 reachable", data.ipv6],
                ["Dual-stack", data.dualStack],
                ["No hostname found", data.noHost],
                ["No map location", data.unmapped],
                ["Retired (all time)", data.retiredTotal],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-muted">{label}</dt>
                <dd className="tabular-nums">
                  {n(value)} <span className="text-xs text-muted">{percent(value, data.total)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card header={<Heading title="Most viewed servers" />}>
          <RankedList
            rows={data.mostViewed.map((row) => ({
              label: (
                <Link href={speedtestHref(row.id)} className="hover:underline">
                  {row.sponsor} <span className="text-muted">· {row.city}</span>
                </Link>
              ),
              value: row.views,
            }))}
          />
        </Card>
        <Card
          header={<Heading title="Recent status changes" note={`Speedtest and iperf3 · last ${rangeLabel}`} />}

          footer={<FeedLink href="/feed" label="Subscribe to status changes" />}
        >
          <ServiceEventList events={recentActivity} empty={`No status changes in the last ${rangeLabel}.`} />
        </Card>
      </div>
    </div>
  );
}
