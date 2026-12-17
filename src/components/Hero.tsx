import Form from "next/form";
import Link from "next/link";
import { Icon } from "@iconify/react";
import arrowRight from "@iconify-icons/lucide/arrow-right";
import search from "@iconify-icons/lucide/search";
import route from "@iconify-icons/lucide/route";
import type { getGlobeActivity, getServiceOverview } from "@/lib/overview";
import LiveGlobe from "@/components/LiveGlobe";
import HealthIcon from "@/components/HealthIcon";
import { formatNumber as n } from "@/lib/format";

const focus = "focus-visible:outline-2 focus-visible:outline-accent";

export default function Hero({
  stats,
  markers,
  activity,
  recentSearches,
}: {
  stats: Awaited<ReturnType<typeof getServiceOverview>>;
  markers: { lat: number; lng: number }[];
  activity: ReturnType<typeof getGlobeActivity>;
  recentSearches: string[];
}) {
  const { speedtest, iperf3, probe, traces } = stats;
  const tiles = [
    ["Speedtest servers", speedtest.total, "", undefined, "/speedtest"],
    ["iperf3 servers", iperf3.total, "", undefined, "/iperf3"],
    ["Atlas probes", probe.total, "", undefined, "/probes"],
    ["Countries", stats.countries, "", undefined, "/countries"],
    ["Servers healthy", speedtest.online + iperf3.online, "text-green-500", "online", "/discover?health=online"],
    ["Traceroutes run", traces.total, "", undefined, "/trace"],
  ] as const;

  return (
    <div className="container mx-auto grid items-center gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Network test endpoints, mapped and monitored</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl xl:text-6xl">
          Discover, monitor, and explore <span className="text-accent">network test endpoints worldwide.</span>
        </h1>
        <p className="mt-5 max-w-xl text-base text-muted md:text-lg">
          Search {n(speedtest.total)} Ookla speedtest servers and {n(iperf3.total)} iperf3 servers in {n(stats.countries)} countries, see which are answering right now, and trace the route to any host
          from {n(probe.total)} RIPE Atlas probes.
        </p>

        <Form action="/discover" className="mt-7 max-w-2xl">
          <label className="flex h-14 items-center gap-2 rounded-xl border border-borders bg-foreground pl-4 pr-1.5 shadow-sm transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
            <span className="sr-only">Search servers</span>
            <Icon icon={search} ssr className="size-5 shrink-0 text-muted" aria-hidden="true" />
            <input
              name="search"
              type="search"
              maxLength={100}
              data-search-shortcut
              aria-keyshortcuts="/ Control+K Meta+K"
              placeholder="City, provider, hostname, IP, ASN or server ID"
              className="min-w-0 flex-1 bg-transparent text-base text-primary outline-none placeholder:text-muted"
            />
            <button type="submit" className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 ${focus}`}>
              <span className="hidden sm:inline">Search servers</span>
              <span className="sm:hidden">Search</span>
              <Icon icon={arrowRight} ssr className="size-4" aria-hidden="true" />
            </button>
          </label>
        </Form>
        <Link href="/trace" className={`mt-3 inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-primary ${focus}`}>
          <Icon icon={route} ssr className="size-4" aria-hidden="true" />
          Or run a traceroute / MTR from Atlas probes
          <Icon icon={arrowRight} ssr className="size-3.5" aria-hidden="true" />
        </Link>
        {recentSearches.length > 0 && (
          <div className="mt-3 flex h-9 max-w-2xl flex-wrap items-center gap-2 overflow-hidden py-1">
            <span className="shrink-0 text-xs text-muted">Recent searches:</span>
            {recentSearches.map((query) => (
              <Link
                key={query}
                href={`/discover?search=${encodeURIComponent(query)}`}
                className={`shrink-0 whitespace-nowrap rounded-full border border-borders bg-foreground px-3 py-1 text-xs text-muted transition-colors hover:border-accent hover:text-primary ${focus}`}
              >
                {query}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* lg: the column stretches to the left side's height, and the square globe fills the smaller of its width and height. */}
      <div className="flex items-center justify-center lg:self-stretch lg:[container-type:size]">
        <LiveGlobe markers={markers} activity={activity} className="w-full max-w-105 lg:size-[min(100cqw,100cqh)] lg:max-w-none" />
      </div>

      <div className="lg:col-span-2">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.map(([label, value, text, state, href]) => (
            <div
              key={label}
              className="relative rounded-xl border border-borders bg-foreground/80 px-4 py-3 transition-colors hover:border-accent has-focus-visible:outline-2 has-focus-visible:outline-accent"
            >
              {/* The link's ::after covers the whole tile, so the tile is one click target without nesting dt/dd in an <a>. */}
              <dt className="text-xs uppercase tracking-wider text-muted">
                <Link href={href} className="flex items-center gap-1.5 outline-none after:absolute after:inset-0">
                  {state !== undefined && <HealthIcon health={state} />}
                  {label}
                </Link>
              </dt>
              <dd className={`mt-1 text-2xl font-semibold tabular-nums ${text}`}>{n(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
