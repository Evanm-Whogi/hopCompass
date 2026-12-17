"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Pagination from "@/components/Pagination";
import TableFilters, { type Filters } from "@/components/TableFilters";
import type { getServerPage } from "@/lib/speedtest/queries";
import { healthLabel, serverHref, serviceOptions, type Service } from "@/lib/discover";
import HealthIcon from "@/components/HealthIcon";
import WatchButton from "@/components/WatchButton";
import { useLoadingBar } from "@/components/NavProgress";
import { speedtestHref } from "@/lib/links";
import { formatNumber } from "@/lib/format";

// Rows with a service come from the all-services directory (/api/directory); without one they are speedtest servers.
type Page = { servers: (Omit<Awaited<ReturnType<typeof getServerPage>>["servers"][number], "city"> & { service?: Service; city: string | null })[]; total: number; page: number };

type SortKey = "id" | "sponsor" | "host" | "location" | "health" | "views";
const columns: { key: SortKey; label: string }[] = [
  { key: "id", label: "Server ID" },
  { key: "sponsor", label: "Sponsor" },
  { key: "host", label: "Host" },
  { key: "location", label: "Location" },
  { key: "health", label: "Health" },
  { key: "views", label: "Views" },
];

const allServices = serviceOptions.map(([value]) => value);
// Service badges sit next to the IPv4/IPv6 ones; colors follow the map's service rings (serviceRing). Speedtest rows need none.
const serviceBadge: Partial<Record<Service, [string, string]>> = {
  iperf3: ["iperf3", "border-blue-500/40 bg-blue-500/10 text-blue-400"],
  probe: ["Atlas", "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-400"],
};

// `scope` (countryCode, asn or sponsor) is sent with every request to limit the directory, as on the browse pages.
// `serviceFilter` (the all-services directory) adds the service checkboxes.
export default function Table({
  initial,
  countries,
  scope = {},
  title,
  endpoint = "/api/speedtest/servers",
  serviceFilter = false,
}: {
  initial: Page;
  countries: string[];
  scope?: Record<string, string>;
  title: string;
  endpoint?: string;
  serviceFilter?: boolean;
}) {
  const [filters, setFilters] = useState<Filters>({ search: "", health: "", ipType: "", country: "" });
  const [services, setServices] = useState<Service[]>(allServices);
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<{ key: SortKey; direction: "ascending" | "descending" }>({ key: "views", direction: "descending" });

  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const first = useRef(true);
  useLoadingBar(loading);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        const params = new URLSearchParams({
          ...scope,
          ...filters,
          ...(serviceFilter && services.length < allServices.length && { services: services.join(",") }),
          page: String(page),
          sort: sortBy.key,
          direction: sortBy.direction,
        });

        setLoading(true);
        setError(false);
        try {
          const response = await fetch(`${endpoint}?${params}`, { signal: controller.signal });
          if (!response.ok) throw new Error("Search failed");
          setData(await response.json());
        } catch {
          if (!controller.signal.aborted) setError(true);
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      filters.search ? 250 : 0,
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps -- scope is fixed for the page
  }, [filters, services, page, sortBy]);

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const updateSort = (key: SortKey) => {
    setSortBy((current) => ({ key, direction: current?.key === key && current.direction === "ascending" ? "descending" : "ascending" }));

    setPage(1);
  };

  return (
    <div className="container mx-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent">Explore the network</p>
          <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h2>
        </div>
        <p className="text-sm text-muted" aria-live="polite">
          <span className="font-semibold text-primary">{data.total}</span> matching servers {loading && "· Loading…"}
        </p>
      </div>
      <TableFilters
        filters={filters}
        onChange={updateFilter}
        countries={countries}
        {...(serviceFilter && {
          services,
          onServicesChange: (next: Service[]) => {
            setServices(next);
            setPage(1);
          },
        })}
      />
      {error && (
        <p className="mb-4 text-sm text-red-400" role="alert">
          Could not load servers. Try changing a filter.
        </p>
      )}
      <div className="overflow-hidden rounded-xl border border-borders bg-foreground" aria-busy={loading}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="border-b border-borders bg-background/50 text-xs uppercase tracking-wider text-muted">
              <tr>
                {columns.map(({ key, label }) => (
                  <th key={key} scope="col" aria-sort={sortBy.key === key ? sortBy.direction : "none"} className="px-5 py-4 font-medium">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 whitespace-nowrap text-left hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
                      onClick={() => updateSort(key)}
                    >
                      {label}
                      <span aria-hidden="true" className={sortBy.key === key ? "text-accent" : "text-muted"}>
                        {sortBy.key === key ? (sortBy.direction === "ascending" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-borders/70">
              {data.servers.map((server) => (
                <tr key={`${server.service ?? "speedtest"}-${server.id}`} className="relative transition-colors hover:bg-background/50">
                  <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <WatchButton service={server.service} id={server.id} compact />
                      <Link
                        href={server.service ? serverHref({ service: server.service, id: server.id }) : speedtestHref(server.id)}

                        className="after:absolute after:inset-0 after:content-['']"
                      >
                        #{server.id}
                      </Link>
                    </span>
                  </td>
                  <td className="px-5 py-4 font-medium">{server.sponsor}</td>
                  <td className="px-5 py-4 font-mono text-xs text-muted">
                    {server.host ?? (server.service === "probe" ? "—" : "Not available")}
                    {(server.ipv4 || server.ipv6 || (server.service && serviceBadge[server.service])) && (
                      <div className="mt-2 flex gap-1.5">
                        {server.service && serviceBadge[server.service] && (
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] uppercase ${serviceBadge[server.service]![1]}`}>{serviceBadge[server.service]![0]}</span>
                        )}
                        {server.ipv4 && <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] uppercase text-accent">IPv4</span>}
                        {server.ipv6 && <span className="rounded border border-borders px-1.5 py-0.5 text-[10px] uppercase">IPv6</span>}
                      </div>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {server.city && `${server.city}, `}
                    <span className={server.city ? "text-muted" : undefined}>{server.country || "Unknown"}</span>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4">
                    <span className="inline-flex items-center gap-2">
                      <HealthIcon health={server.health} />
                      {server.health ? healthLabel[server.health] : "Not checked"}
                    </span>
                  </td>
                  <td className="px-5 py-4 tabular-nums">{server.service && server.service !== "speedtest" ? <span className="text-muted">—</span> : formatNumber(server.viewCount ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data.total === 0 && <p className="px-5 py-12 text-center text-sm text-muted">No servers match your filters.</p>}
      </div>
      <Pagination page={data.page} pageCount={Math.max(1, Math.ceil(data.total / 10))} pageSize={10} total={data.total} onPageChange={setPage} />
    </div>
  );
}
