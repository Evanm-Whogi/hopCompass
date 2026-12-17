"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import HealthIcon from "@/components/HealthIcon";
import Pagination from "@/components/Pagination";
import TableFilters, { type Filters } from "@/components/TableFilters";
import { healthLabel } from "@/lib/discover";
import { portLabel } from "@/lib/iperf3/parse";
import { iperf3Href } from "@/lib/links";
import type { Iperf3ListItem } from "@/lib/iperf3/queries";

const PAGE_SIZE = 25;
const badge = "rounded border border-borders px-1.5 py-0.5 text-[10px]";

// The whole directory arrives with the page (a few hundred rows), so filtering and paging happen in the browser.
function filterIperf3(servers: Iperf3ListItem[], filters: Filters) {
  const search = filters.search.trim().toLowerCase();
  return servers.filter(
    (server) =>
      (!search ||
        [server.host, server.provider, server.city, server.country, server.asnName, server.ipv4Address, server.ipv6Address, server.asn && `as${server.asn}`].some(
          (value) => value && String(value).toLowerCase().includes(search),
        )) &&
      (!filters.health || (filters.health === "unknown" ? server.health === null : server.health === filters.health)) &&
      (!filters.ipType || (filters.ipType === "ipv4" ? server.ipv4Address !== null : server.ipv6Address !== null)) &&
      (!filters.country || server.country === filters.country),
  );
}

export default function Iperf3Table({ servers, countries, title = "Servers" }: { servers: Iperf3ListItem[]; countries: string[]; title?: string }) {
  const [filters, setFilters] = useState<Filters>({ search: "", health: "", ipType: "", country: "" });
  const [page, setPage] = useState(1);
  const matching = useMemo(() => filterIperf3(servers, filters), [servers, filters]);
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);

  return (
    <div className="container mx-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
        <p className="text-sm text-muted" aria-live="polite">
          <span className="font-semibold text-primary">{matching.length}</span> matching servers
        </p>
      </div>
      <TableFilters
        filters={filters}
        onChange={(key, value) => {
          setFilters((old) => ({ ...old, [key]: value }));
          setPage(1);
        }}
        countries={countries}
      />
      <div className="overflow-hidden rounded-xl border border-borders bg-foreground">
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="border-b border-borders bg-background/50 text-xs uppercase tracking-wider text-muted">
              <tr>
                {["Host", "Ports", "Provider", "Location", "Health", "Uptime 30d"].map((label) => (
                  <th key={label} scope="col" className="px-5 py-4 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-borders/70">
              {matching.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((server) => (
                <tr key={server.id} className="relative transition-colors hover:bg-background/50">
                  <td className="px-5 py-4 font-mono text-xs">
                    <Link href={iperf3Href(server.id)} className="after:absolute after:inset-0 after:content-[''] hover:underline">
                      {server.host}
                    </Link>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {server.options?.includes("-6") && <span className={badge}>IPv6</span>}
                      {server.options?.includes("-u") && <span className={badge}>UDP</span>}
                      {server.capacity && <span className={badge}>{server.capacity} Gbit/s</span>}
                      {server.source === "speedtest_scan" && (
                        <span className={badge} title="Found on a speedtest host, not in the public list">
                          found by scan
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-muted">{portLabel(server)}</td>
                  <td className="px-5 py-4 font-medium">{server.provider ?? <span className="text-muted">Unknown</span>}</td>
                  <td className="px-5 py-4">
                    {server.city ?? "Unknown"}
                    {server.country && (
                      <>
                        , <span className="text-muted">{server.country}</span>
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <span className="inline-flex items-center gap-2">
                      <HealthIcon health={server.health} />
                      {server.health ? healthLabel[server.health] : "Not checked"}
                    </span>
                  </td>
                  <td className="px-5 py-4 tabular-nums">{server.uptime30d === null ? "—" : `${server.uptime30d.toFixed(1)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {matching.length === 0 && <p className="px-5 py-12 text-center text-sm text-muted">No servers match your filters.</p>}
      </div>
      <Pagination page={current} pageCount={pageCount} pageSize={PAGE_SIZE} total={matching.length} onPageChange={setPage} />
    </div>
  );
}
