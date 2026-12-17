export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listMetadata } from "@/lib/site";
import { BrowseHeader, type Tile } from "@/components/BrowsePage";
import HealthIcon from "@/components/HealthIcon";
import { getProbePage, getProbeSummary, PROBE_PAGE_SIZE, type ProbeSearch } from "@/lib/atlas/queries";
import { probeHref } from "@/lib/links";
import { formatNumber } from "@/lib/format";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return {
    title: "RIPE Atlas probes list",
    description: "Every active RIPE Atlas probe and anchor worldwide: connection status, network (ASN), country and 30-day uptime history. Pick one to run a traceroute from.",
    ...listMetadata("/probes", await searchParams, ["search", "country", "status", "anchor"]),
  };
}

const control = "h-11 rounded-lg border border-borders bg-foreground px-3 text-sm text-primary outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value.slice(0, 100) : "");

export default async function ProbesPage({ searchParams }: Props) {
  const params = await searchParams;
  const filters: ProbeSearch = {
    search: one(params.search),
    country: one(params.country).toUpperCase(),
    status: one(params.status),
    anchor: one(params.anchor) === "1",
    page: Number(one(params.page)) || 1,
  };

  const [summary, { probes, total, page, pageCount }] = await Promise.all([getProbeSummary(), getProbePage(filters)]);
  if (filters.page! > pageCount) notFound();
  const tiles: Tile[] = [
    ["Active probes", summary.connected + summary.disconnected, undefined],
    ["Connected", summary.connected, "online"],
    ["Disconnected", summary.disconnected, "offline"],
    ["Anchors", summary.anchors, undefined],
    ["Countries", summary.countryCount, undefined],
  ];
  // Page links keep the current filters.
  const pageHref = (target: number) =>
    `/probes?${new URLSearchParams({
      ...(filters.search && { search: filters.search }),
      ...(filters.country && { country: filters.country }),
      ...(filters.status && { status: filters.status }),
      ...(filters.anchor && { anchor: "1" }),
      page: String(target),
    })}`;
  const subtitle = (
    <>
      Probes from the{" "}
      <a href="https://atlas.ripe.net/" className="text-accent hover:underline" rel="noopener noreferrer" target="_blank">
        RIPE Atlas
      </a>{" "}
      network, synced hourly. Health is Atlas&apos;s own connected/disconnected status. Locations are approximate, as published by Atlas.
    </>
  );

  return (
    <div className="container mx-auto space-y-6 py-8">
      <BrowseHeader eyebrow="RIPE Atlas" title="Atlas probes" subtitle={subtitle} tiles={tiles} actions={[{ href: "/discover?services=probe", label: "View on map" }]} />

      <form method="get" action="/probes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1fr)_200px_180px_auto_auto]">
        <label className="sr-only" htmlFor="probe-search">
          Search probes
        </label>
        <input id="probe-search" name="search" type="search" defaultValue={filters.search} maxLength={100} placeholder="Search description, probe ID, AS number, prefix, tag…" className={control} />
        <label className="sr-only" htmlFor="probe-country">
          Country
        </label>
        <select id="probe-country" name="country" defaultValue={filters.country} className={control}>
          <option value="">All countries</option>
          {summary.countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name} ({formatNumber(country.total)})
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="probe-status">
          Status
        </label>
        <select id="probe-status" name="status" defaultValue={filters.status} className={control}>
          <option value="">Any status</option>
          <option value="connected">Connected</option>
          <option value="disconnected">Disconnected</option>
        </select>
        <label className="flex h-11 items-center gap-2 rounded-lg border border-borders bg-foreground px-3 text-sm">
          <input type="checkbox" name="anchor" value="1" defaultChecked={filters.anchor} className="size-4 accent-accent" />
          Anchors only
        </label>
        <button
          type="submit"
          className="h-11 rounded-lg border border-accent/40 bg-accent/10 px-4 text-sm font-medium text-accent hover:bg-accent/20 focus-visible:outline-2 focus-visible:outline-accent"
        >
          Filter
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-borders bg-foreground">
        <div className="flex items-center justify-between border-b border-borders px-5 py-3 text-sm">
          <h2 className="font-semibold">Probes</h2>
          <p className="text-muted" aria-live="polite">
            <span className="font-semibold text-primary">{formatNumber(total)}</span> matching
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="border-b border-borders bg-background/50 text-xs uppercase tracking-wider text-muted">
              <tr>
                {["Probe", "Description", "Country", "Network", "Status"].map((label) => (
                  <th key={label} scope="col" className="px-5 py-4 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-borders/70">
              {probes.map((probe) => (
                <tr key={probe.id} className="relative transition-colors hover:bg-background/50">
                  <td className="whitespace-nowrap px-5 py-4 font-mono text-xs">
                    <Link href={probeHref(probe.id)} className="after:absolute after:inset-0 after:content-[''] hover:underline">
                      #{probe.id}
                    </Link>
                    {probe.isAnchor && <span className="ml-2 rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] text-accent">Anchor</span>}
                  </td>
                  <td className="max-w-80 truncate px-5 py-4">{probe.description ?? <span className="text-muted">No description</span>}</td>
                  <td className="px-5 py-4">{probe.country ?? "Unknown"}</td>
                  <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-muted">{probe.asnV4 ? `AS${probe.asnV4}` : probe.asnV6 ? `AS${probe.asnV6}` : "—"}</td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <span className="inline-flex items-center gap-2">
                      <HealthIcon health={probe.health} />
                      {probe.status === "connected" ? "Connected" : "Disconnected"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {total === 0 && <p className="px-5 py-12 text-center text-sm text-muted">No probes match your filters.</p>}
      </div>

      <nav aria-label="Pagination" className="flex items-center justify-between text-sm text-muted">
        <p>
          Showing {total ? formatNumber((page - 1) * PROBE_PAGE_SIZE + 1) : 0}–{formatNumber(Math.min(page * PROBE_PAGE_SIZE, total))} of {formatNumber(total)}
        </p>
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="rounded border border-borders px-3 py-1.5 hover:border-accent hover:text-accent">
              Previous
            </Link>
          ) : (
            <span className="rounded border border-borders px-3 py-1.5 opacity-50">Previous</span>
          )}
          <span>
            Page {page} of {formatNumber(pageCount)}
          </span>
          {page < pageCount ? (
            <Link href={pageHref(page + 1)} className="rounded border border-borders px-3 py-1.5 text-primary hover:border-accent hover:text-accent">
              Next
            </Link>
          ) : (
            <span className="rounded border border-borders px-3 py-1.5 opacity-50">Next</span>
          )}
        </div>
      </nav>
    </div>
  );
}
