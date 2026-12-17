"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import TableFilters from "@/components/TableFilters";
import DiscoverMap, { type MapStyles } from "@/components/DiscoverMap";
import {
  capabilityOptions,
  defaultFilters,
  filterServers,
  isFiltering,
  healthOptions,
  healthText,
  ipTypeOptions,
  locationKey,
  placeLabel,
  serverHref,
  serverKey,
  serviceLabel,
  serviceOptions,
  serviceRing,
  sortByDistance,
  toDiscoverQuery,
  type DiscoverFilters,
  type MapServer,
  type Service,
} from "@/lib/discover";
import HealthIcon from "@/components/HealthIcon";
import { useLoadingBar } from "@/components/NavProgress";
import { measureLatency } from "@/lib/browserLatency";
import { formatNumber } from "@/lib/format";

type ListKey = "services" | "health" | "ipType" | "capabilities";
const LIST_LIMIT = 200;
const PING_LIMIT = 10;

function summarize(servers: MapServer[]) {
  const cities = new Set<string>();
  const countries = new Set<string>();
  const stats = { online: 0, degraded: 0, offline: 0, notChecked: 0, unmapped: 0 };
  const services: Record<Service, number> = { speedtest: 0, iperf3: 0, probe: 0 };
  for (const server of servers) {
    services[server.service]++;
    if (server.city) cities.add(`${server.city}|${server.country}`);
    countries.add(server.country);
    if (server.health) stats[server.health]++;
    else stats.notChecked++;
    if (server.latitude === null || server.longitude === null) stats.unmapped++;
  }

  return { ...stats, services, cities: cities.size, countries: countries.size };
}

export default function Discover({
  servers,
  countries,
  mapStyles,
  initialFilters,
  initialNear,
}: {
  servers: MapServer[];
  countries: string[];
  mapStyles: MapStyles;
  initialFilters: DiscoverFilters;
  initialNear: boolean;
}) {
  const [filters, setFilters] = useState(initialFilters);
  const initialSearch = initialFilters.search;
  // Searches from the URL (homepage) or typed here feed the recent-search pills and trending lookups.
  // The pause means only the term the user settles on is recorded, not every keystroke.
  useEffect(() => {
    const search = filters.search.trim();
    if (search.length < 2) return;
    const timer = setTimeout(
      () => {
        fetch("/api/searches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ search }) }).catch(() => {});
      },
      search === initialSearch.trim() ? 0 : 1500,
    );

    return () => clearTimeout(timer);
  }, [filters.search, initialSearch]);

  const [selected, setSelected] = useState<{ key: string; label: string } | null>(null);
  // Atlas probes (~17k points) are fetched only once their box is ticked, then kept for the rest of the visit.
  const wantProbes = filters.services.includes("probe");
  const [probes, setProbes] = useState<MapServer[] | null>(null);
  const [probesFailed, setProbesFailed] = useState(false);

  useEffect(() => {
    if (!wantProbes || probes) return;
    const controller = new AbortController();
    fetch("/api/probes/map", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Probe map failed"))))
      .then((data: { probes: MapServer[] }) => setProbes(data.probes))
      .catch(() => {
        if (!controller.signal.aborted) setProbesFailed(true);
      });
    return () => controller.abort();
  }, [wantProbes, probes]);

  const all = useMemo(() => (probes ? [...servers, ...probes] : servers), [servers, probes]);
  const filtered = useMemo(() => filterServers(all, filters), [all, filters]);
  const stats = useMemo(() => summarize(filtered), [filtered]);
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(initialNear);
  useLoadingBar(locating || (wantProbes && !probes && !probesFailed));
  const [locationError, setLocationError] = useState("");
  // Keyed by serverKey: ids repeat across services.
  const [pings, setPings] = useState<Record<string, number | null | "pending">>({});
  const listed = useMemo<(MapServer & { km?: number | null })[]>(() => {
    const shown = selected ? filtered.filter((server) => locationKey(server) === selected.key) : filtered;
    return origin ? sortByDistance(shown, origin) : shown;
  }, [filtered, selected, origin]);

  // Servers with a valid TLS check, so the browser can open wss:// to them from this https page.
  const pingable = listed.filter((server) => server.tls && server.host && server.health !== "offline").slice(0, PING_LIMIT);
  const pingListed = async () => {
    const queue = [...pingable];
    setPings((current) => ({ ...current, ...Object.fromEntries(queue.map((server) => [serverKey(server), "pending" as const])) }));

    // Three at a time, so the measurements don't crowd each other on the visitor's connection.
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let server = queue.shift(); server; server = queue.shift()) {
          const ms = await measureLatency(server.host!);
          setPings((current) => ({ ...current, [serverKey(server)]: ms }));
        }
      }),
    );
  };

  // The position stays in the browser; it is never sent to the server.
  const requestPosition = () => {
    const fail = () => {
      setLocationError("Location unavailable. Pick a country instead.");
      setLocating(false);
    };

    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setOrigin({ lat: coords.latitude, lng: coords.longitude });
        setSelected(null);
        setLocating(false);
      },
      fail,
      { timeout: 10000, maximumAge: 600000 },
    );
  };

  const locate = () => {
    setLocating(true);
    setLocationError("");
    requestPosition();
  };

  // A /discover?near=1 link starts locating right away (locating already starts true).
  useEffect(() => {
    if (initialNear) requestPosition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // replaceState updates the URL without re-running the server page, which would reload every server.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname + toDiscoverQuery(filters, origin !== null || locating));
  }, [filters, origin, locating]);

  const filtering = isFiltering(filters);

  const updateFilter = (key: "search" | "country", value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setSelected(null);
  };

  const toggleFilter = (key: ListKey, value: string) => {
    // Re-ticking Atlas probes after a failed load retries it.
    if (key === "services" && value === "probe") setProbesFailed(false);
    setFilters((current) => ({ ...current, [key]: current[key].includes(value) ? current[key].filter((item) => item !== value) : [...current[key], value] }));

    setSelected(null);
  };

  const checkboxGroups: [ListKey, string, readonly (readonly [string, string])[]][] = [
    ["services", "Services", serviceOptions],
    ["health", "Health status", healthOptions],
    ["ipType", "IP types", ipTypeOptions],
    ["capabilities", "Capabilities", capabilityOptions],
  ];

  // Per-service cards double as the map legend: the swatch is that service's dot ring.
  // Every service always gets a card so the legend is complete; probes read "Off" while unticked, since they aren't loaded then.
  const statCards: (readonly [string, number | string, string, Service?])[] = [
    ...serviceOptions.map(([service]) => {
      const value = service === "probe" && !wantProbes ? "Off" : stats.services[service];
      return [serviceLabel[service], value, value ? "" : "opacity-50", service] as const;
    }),
    ["Cities", stats.cities, ""],
    ["Countries", stats.countries, ""],
    ["Online", stats.online, "text-green-500"],
    ["Degraded", stats.degraded, "text-yellow-500"],
    ["Offline", stats.offline, "text-red-500"],
    ["Not checked", stats.notChecked, ""],
  ];

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden md:flex-row">
      <aside className="shrink-0 overflow-y-auto border-b border-borders bg-foreground p-5 md:w-80 md:border-b-0 md:border-r">
        <h1 className="mb-4 text-sm font-semibold uppercase tracking-wider text-muted">Filters</h1>
        <TableFilters
          className="grid gap-3"
          filters={{ search: filters.search, country: filters.country }}
          onChange={(key, value) => updateFilter(key as "search" | "country", value)}
          countries={countries}
        />
        <div className="mt-3">
          <button
            type="button"
            disabled={locating}
            onClick={origin ? () => setOrigin(null) : locate}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-borders bg-foreground px-3 text-sm text-primary transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            <svg className="size-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
            </svg>
            {locating ? "Locating…" : origin ? "Clear location" : "Servers near me"}
          </button>
          {locationError ? (
            <p role="alert" className="mt-2 text-xs text-red-500">
              {locationError}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted">{origin ? "Sorted nearest first by approximate distance to each server's city." : "Your location stays in this browser."}</p>
          )}
        </div>
        {checkboxGroups.map(([key, legend, options]) => (
          <fieldset key={key} className="mt-5">
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{legend}</legend>
            {options.map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2.5 py-1 text-sm">
                <input type="checkbox" className="size-4 accent-accent" checked={filters[key].includes(value)} onChange={() => toggleFilter(key, value)} />
                {label}
                {key === "services" && (
                  <span aria-hidden="true" className="ml-auto size-3 rounded-full border-[2.5px] ring-1 ring-borders" style={{ borderColor: serviceRing[value as keyof typeof serviceRing] }} />
                )}
              </label>
            ))}
            {key === "services" && <p className="mt-1 text-xs text-muted">A dot&apos;s ring shows the rarest service there, so blue means iperf3 is available.</p>}
          </fieldset>
        ))}
        {wantProbes && (
          <p role="status" className={`mt-3 text-xs ${probesFailed ? "text-red-500" : "text-muted"}`}>
            {probesFailed
              ? "Atlas probes could not be loaded. Untick and tick to retry."
              : probes
                ? `${formatNumber(probes.length)} active RIPE Atlas probes: where traceroutes run from.`
                : "Loading Atlas probes…"}
          </p>
        )}
        <p className="mt-5 text-xs text-muted">
          Approximate city locations ·{" "}
          <a href="https://www.geonames.org/" className="hover:underline">
            GeoNames
          </a>
          {stats.unmapped > 0 && ` · ${formatNumber(stats.unmapped)} servers have no location`}
        </p>
      </aside>

      <div className="relative min-h-0 flex-1" role="region" aria-label="Map of server locations">
        <DiscoverMap servers={filtered} styles={mapStyles} fitToResults={filtering} focus={origin} onSelectCity={setSelected} />
        <dl className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex gap-2 overflow-x-auto">
          {statCards.map(([label, value, color, service]) => (
            <div key={label} className="pointer-events-auto shrink-0 rounded-lg border border-borders bg-foreground/95 px-3 py-2 shadow-lg backdrop-blur">
              <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted">
                {service && <span aria-hidden="true" className="size-2.5 rounded-full border-2 ring-1 ring-borders" style={{ borderColor: serviceRing[service] }} />}
                {label}
              </dt>
              <dd className={`text-base font-semibold tabular-nums ${color}`}>{typeof value === "number" ? formatNumber(value) : value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {(filtering || selected || origin) && (
        <section className="flex max-h-[45%] shrink-0 flex-col border-t border-borders bg-foreground md:max-h-none md:w-96 md:border-l md:border-t-0" aria-live="polite">
          <header className="flex items-start justify-between gap-3 border-b border-borders px-5 py-4">
            <div>
              <h2 className="font-semibold">
                <span className="tabular-nums">{formatNumber(listed.length)}</span> {listed.length === 1 ? "server" : "servers"}
              </h2>
              {selected && <p className="text-sm text-muted">in {selected.label}</p>}
              {origin && <p className="text-sm text-muted">Nearest to you first</p>}
              {pingable.length > 0 && (
                <button
                  type="button"
                  onClick={pingListed}
                  disabled={Object.values(pings).includes("pending")}
                  className="mt-1 text-xs text-accent hover:underline disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
                  title="WebSocket round trip from your browser; opens a connection from your IP to each server"
                >
                  Ping {origin ? "the nearest " : ""}
                  {pingable.length} from your browser
                </button>
              )}
            </div>
            <button
              type="button"
              className="text-sm text-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
              onClick={() => {
                if (selected) return setSelected(null);
                setFilters(defaultFilters);
                setOrigin(null);
              }}
            >
              {selected ? "Show all matches" : "Clear filters"}
            </button>
          </header>
          <ul className="flex-1 divide-y divide-borders/70 overflow-y-auto">
            {listed.slice(0, LIST_LIMIT).map((server) => (
              <li key={serverKey(server)} className="relative px-5 py-3 transition-colors hover:bg-background/50">
                <Link href={serverHref(server)} className="font-medium after:absolute after:inset-0 after:content-['']">
                  {server.sponsor}
                </Link>
                <p className="text-sm text-muted">
                  {placeLabel(server)}
                  {server.km != null && <span className="tabular-nums"> · ~{formatNumber(Math.round(server.km))} km</span>}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                  <HealthIcon health={server.health} className="size-3" />
                  <span className={`capitalize ${server.health ? healthText[server.health] : "text-muted"}`}>{server.health ?? "Not checked"}</span>
                  <span className="rounded border border-borders px-1.5 py-0.5 text-[10px]">{serviceLabel[server.service]}</span>
                  {server.ipv4 && <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] uppercase text-accent">IPv4</span>}
                  {server.ipv6 && <span className="rounded border border-borders px-1.5 py-0.5 text-[10px] uppercase">IPv6</span>}
                  <span className="ml-auto flex gap-2 font-mono text-muted">
                    {pings[serverKey(server)] !== undefined && (
                      <span className={typeof pings[serverKey(server)] === "number" ? "font-semibold text-primary" : ""}>
                        {pings[serverKey(server)] === "pending" ? "…" : pings[serverKey(server)] === null ? "no reply" : `${pings[serverKey(server)]} ms`}
                      </span>
                    )}
                    <span>#{server.id}</span>
                  </span>
                </div>
              </li>
            ))}
            {listed.length === 0 && <li className="px-5 py-12 text-center text-sm text-muted">No servers match your filters.</li>}
          </ul>
          {/* shortcut: list capped instead of virtualized; upgrade if people need to scroll thousands of rows. */}
          {listed.length > LIST_LIMIT && (
            <p className="border-t border-borders px-5 py-3 text-xs text-muted">
              Showing {LIST_LIMIT} of {formatNumber(listed.length)}. Narrow the filters or click a city to see more.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
