export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import Link from "next/link";
import Card, { CardHeading as Heading } from "@/components/Card";
import ServiceEventList from "@/components/ServiceEventList";
import FeedLink from "@/components/FeedLink";
import Hero from "@/components/Hero";
import RankedList from "@/components/RankedList";
import Table from "@/components/Table";
import { CREDITS_PER_RESULT } from "@/lib/atlas/trace";
import { healthLabel, serverHref, serverKey, serviceLabel } from "@/lib/discover";
import { getCountries, getRecentSearches, getTopCountries, getTrendingSearches } from "@/lib/speedtest/queries";
import { getCachedGlobeMarkers, getDirectoryPage, getGlobeActivity, getRecentlyAdded, getRecentServiceEvents, getServiceOverview } from "@/lib/overview";
import HealthIcon from "@/components/HealthIcon";
import { countryHref } from "@/lib/links";
import { formatNumber as n } from "@/lib/format";
import { requireEnv } from "@/lib/env";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const today = new Date(new Date().setUTCHours(0, 0, 0, 0));
  const [stats, markers, recentlyAdded, recentActivity, topCountries, countries, page, recentSearches, trending] = await Promise.all([
    getServiceOverview({ since: today }),
    getCachedGlobeMarkers(),
    getRecentlyAdded(8),
    getRecentServiceEvents(6),
    getTopCountries(5),
    getCountries(),
    getDirectoryPage(),
    getRecentSearches(8),
    getTrendingSearches(6),
  ]);
  const { traces } = stats;
  // Not awaited: the globe draws its dots right away and adds traceroutes and pulses when this streams in.
  const activity = getGlobeActivity();
  const resultsLeft = Math.max(0, Math.floor((traces.credits.cap - traces.credits.spent) / CREDITS_PER_RESULT));

  const site = requireEnv("SITE_URL");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: site,
    description:
      "HopCompass brings the world's network testing infrastructure together in one place. Explore thousands of Ookla Speedtest servers, iperf3 endpoints, and RIPE Atlas probes on an interactive global map. Check endpoint availability, monitor server health, and trace network routes to any host from probes around the world.",
    potentialAction: { "@type": "SearchAction", target: `${site}/discover?search={search_term_string}`, "query-input": "required name=search_term_string" },
  };

  return (
    <>
      {/* Escaped "<" so the JSON can never close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section id="hero" className="border-b border-borders bg-foreground/40 pt-12 pb-8 md:pt-16">
        <Hero stats={stats} markers={markers} activity={activity} recentSearches={recentSearches} />
      </section>

      <section aria-label="Live snapshot" className="container mx-auto grid items-start gap-6 pt-8 pb-4 lg:grid-cols-3">
        <div className="grid gap-6 lg:col-span-2">
          <Card header={<Heading title="Recently added servers" note="Newest speedtest and iperf3 servers, from the scheduled imports and port scans" />}>
            {recentlyAdded.length ? (
              <div className="-m-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase tracking-wider text-muted">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Server
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Service
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Location
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Health
                      </th>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Added
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borders border-t border-borders">
                    {recentlyAdded.map((row) => (
                      <tr key={serverKey(row)}>
                        <td className="max-w-56 truncate px-5 py-3">
                          <Link href={serverHref(row)} className="hover:underline">
                            {row.name}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-muted">{serviceLabel[row.service]}</td>
                        <td className="px-5 py-3 text-muted">{row.place}</td>
                        <td className="px-5 py-3">
                          <span className="inline-flex items-center gap-1.5">
                            <HealthIcon health={row.health} />
                            {row.health ? healthLabel[row.health] : "Not checked"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted">{row.firstSeenAt.toISOString().slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">No servers imported yet.</p>
            )}
          </Card>
          <Card
            header={
              <>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">Recent status changes</h2>
                  <FeedLink href="/feed" label="Status feed" />
                </div>
                <p className="mt-1 text-sm text-muted">From this site&apos;s speedtest and iperf3 health checks</p>
              </>
            }
          >
            <ServiceEventList events={recentActivity} empty="No status changes recorded yet." />
          </Card>
        </div>

        <div className="grid gap-6">
          <Card
            header={<Heading title="Traceroute & MTR" note="Trace the path to any public host from RIPE Atlas probes worldwide" />}

            footer={
              <Link href="/trace" className="text-xs text-muted hover:text-primary hover:underline">
                Run a traceroute →
              </Link>
            }
          >
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted">Runs today</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(traces.inRange)}</dd>
              </div>
              <div>
                <dt className="text-muted">Probe results left today</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(resultsLeft)}</dd>
              </div>
              <div>
                <dt className="text-muted">Atlas probes</dt>
                <dd className="mt-1 tabular-nums">
                  {n(stats.probe.total)} <span className="text-xs text-muted">{n(stats.probe.anchors)} anchors</span>
                </dd>
              </div>
              <div>
                <dt className="text-muted">Connected now</dt>
                <dd className="mt-1 tabular-nums text-green-500">{n(stats.probe.online)}</dd>
              </div>
            </dl>
          </Card>

          <Card
            header={<Heading title="Speedtest coverage by country" note="By server count" />}
            footer={
              <Link href="/insights" className="text-xs text-muted hover:text-primary hover:underline">
                More in Insights →
              </Link>
            }
          >
            <RankedList
              rows={topCountries.map((row) => ({
                label: (
                  <Link href={countryHref(row.countryCode)} className="hover:underline">
                    {row.country}
                  </Link>
                ),
                value: row.total,
              }))}
            />
          </Card>

          <Card header={<Heading title="Trending lookups" note="Most searched this week, on the homepage and Discover map" />}>
            {trending.length ? (
              <ol className="space-y-2 text-sm">
                {trending.map((row, index) => (
                  <li key={row.query} className="flex items-baseline justify-between gap-3">
                    <Link href={`/discover?search=${encodeURIComponent(row.query)}`} className="min-w-0 truncate hover:underline">
                      <span className="mr-2 tabular-nums text-muted">{index + 1}</span>
                      {row.query}
                    </Link>
                    <span className="shrink-0 tabular-nums text-muted">{n(row.total)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">No lookups this week yet.</p>
            )}
          </Card>
        </div>
      </section>

      <section id="table" className="scroll-mt-20 py-12">
        <Table initial={page} countries={countries} endpoint="/api/directory" title="Speedtest, iperf3 & Atlas probe directory" serviceFilter />
      </section>
    </>
  );
}
