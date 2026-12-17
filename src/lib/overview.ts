import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, max, or, sql, type SQL } from "drizzle-orm";
import { union, unionAll, type PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { atlasMeasurements, atlasProbeEvents, atlasProbes, iperf3Events, iperf3Servers, speedtestEvents, speedtestPageViews, speedtestServers } from "@/db/schema";
import type { Health, Service } from "@/lib/discover";
import { creditsSpentToday } from "@/lib/atlas/measure";
import { probeWhere } from "@/lib/atlas/queries";
import { speedtestConditions, type ServerSearch } from "@/lib/speedtest/queries";
import { hopStats, tracePath } from "@/lib/atlas/trace";
import { locateIp } from "@/lib/network";
import { isPublicIp } from "@/lib/probe";
import { likePattern } from "@/lib/search";

// Cross-service numbers for Home and Insights. Each service keeps its own tables; this only reads them side by side.

const healthCounts = (column: PgColumn) => ({
  total: count(),
  online: sql<number>`count(*) filter (where ${column} = 'online')`.mapWith(Number),
  degraded: sql<number>`count(*) filter (where ${column} = 'degraded')`.mapWith(Number),
  offline: sql<number>`count(*) filter (where ${column} = 'offline')`.mapWith(Number),
  notChecked: sql<number>`count(*) filter (where ${column} is null)`.mapWith(Number),
});

const iperf3Active = isNull(iperf3Servers.retiredAt);
const probeActive = inArray(atlasProbes.status, ["connected", "disconnected"]);

export type ServiceEvent = { service: Service; id: number; eventId: number; name: string; place: string; health: Health; note: string; occurredAt: Date };

type ServiceAddition = { service: Service; id: number; name: string; place: string; health: Health; firstSeenAt: Date };

// `codes` limits every service to those countries; `since` sets the window for traces and status-change counts.
export async function getServiceOverview({ codes, since }: { codes?: readonly string[]; since: Date }) {
  const speedtestWhere = codes ? inArray(speedtestServers.countryCode, [...codes]) : undefined;
  const iperf3Where = and(iperf3Active, codes ? inArray(iperf3Servers.countryCode, [...codes]) : undefined);
  const probeWhere = and(probeActive, codes ? inArray(atlasProbes.countryCode, [...codes]) : undefined);
  const [[speedtest], [iperf3], [probe], countryRows, [traces], protocols, credits] = await Promise.all([
    db.select(healthCounts(speedtestServers.health)).from(speedtestServers).where(speedtestWhere),
    db.select(healthCounts(iperf3Servers.health)).from(iperf3Servers).where(iperf3Where),
    db
      .select({ ...healthCounts(atlasProbes.health), anchors: sql<number>`count(*) filter (where ${atlasProbes.isAnchor})`.mapWith(Number) })
      .from(atlasProbes)
      .where(probeWhere),
    // union drops duplicates, so the row count is the number of distinct countries across services.
    union(
      db.select({ code: speedtestServers.countryCode }).from(speedtestServers).where(speedtestWhere),
      db
        .select({ code: sql<string>`${iperf3Servers.countryCode}` })
        .from(iperf3Servers)
        .where(and(iperf3Where, isNotNull(iperf3Servers.countryCode))),
      db
        .select({ code: sql<string>`${atlasProbes.countryCode}` })
        .from(atlasProbes)
        .where(and(probeWhere, isNotNull(atlasProbes.countryCode))),
    ),
    db
      .select({
        total: count(),
        inRange: sql<number>`count(*) filter (where ${atlasMeasurements.requestedAt} >= ${since})`.mapWith(Number),
        results: sql<number>`coalesce(sum(${atlasMeasurements.requested}) filter (where ${atlasMeasurements.requestedAt} >= ${since}), 0)`.mapWith(Number),
      })
      .from(atlasMeasurements),
    db
      .select({ protocol: atlasMeasurements.protocol, total: count() })
      .from(atlasMeasurements)
      .where(gte(atlasMeasurements.requestedAt, since))
      .groupBy(atlasMeasurements.protocol)
      .orderBy(desc(count())),
    creditsSpentToday(),
  ]);

  return { speedtest, iperf3, probe, countries: countryRows.filter((row) => row.code).length, traces: { ...traces, protocols, credits } };
}

// Latest status changes from this app's own monitors (speedtest and iperf3), newest first.
// Atlas probe events are left out: Atlas reports those itself and thousands of probes would drown the list.
export async function getRecentServiceEvents(limit: number, { codes, since }: { codes?: readonly string[]; since?: Date } = {}): Promise<ServiceEvent[]> {
  const window = (column: PgColumn) => (since ? gte(column, since) : undefined);
  const [speedtest, iperf3] = await Promise.all([
    db
      .select({
        id: speedtestServers.id,
        eventId: speedtestEvents.id,
        name: speedtestServers.sponsor,
        city: speedtestServers.city,
        country: speedtestServers.country,
        health: speedtestEvents.health,
        note: speedtestEvents.note,
        occurredAt: speedtestEvents.occurredAt,
      })
      .from(speedtestEvents)
      .innerJoin(speedtestServers, eq(speedtestServers.id, speedtestEvents.serverId))
      .where(and(window(speedtestEvents.occurredAt), codes ? inArray(speedtestServers.countryCode, [...codes]) : undefined))
      .orderBy(desc(speedtestEvents.occurredAt))
      .limit(limit),
    db
      .select({
        id: iperf3Servers.id,
        eventId: iperf3Events.id,
        name: sql<string>`coalesce(${iperf3Servers.provider}, ${iperf3Servers.host})`,
        city: iperf3Servers.city,
        country: iperf3Servers.country,
        health: iperf3Events.health,
        note: iperf3Events.note,
        occurredAt: iperf3Events.occurredAt,
      })
      .from(iperf3Events)
      .innerJoin(iperf3Servers, eq(iperf3Servers.id, iperf3Events.serverId))
      .where(and(window(iperf3Events.occurredAt), codes ? inArray(iperf3Servers.countryCode, [...codes]) : undefined))
      .orderBy(desc(iperf3Events.occurredAt))
      .limit(limit),
  ]);

  return merge([...tag("speedtest", speedtest), ...tag("iperf3", iperf3)], (row) => row.occurredAt, limit);
}

// Newest speedtest and iperf3 servers. Probes are left out: the first Atlas sync adds every probe at once.
export async function getRecentlyAdded(limit: number): Promise<ServiceAddition[]> {
  const [speedtest, iperf3] = await Promise.all([
    db
      .select({
        id: speedtestServers.id,
        name: speedtestServers.sponsor,
        city: speedtestServers.city,
        country: speedtestServers.country,
        health: speedtestServers.health,
        firstSeenAt: speedtestServers.firstSeenAt,
      })
      .from(speedtestServers)
      .orderBy(desc(speedtestServers.firstSeenAt), desc(speedtestServers.id))
      .limit(limit),
    db
      .select({
        id: iperf3Servers.id,
        name: sql<string>`coalesce(${iperf3Servers.provider}, ${iperf3Servers.host})`,
        city: iperf3Servers.city,
        country: iperf3Servers.country,
        health: iperf3Servers.health,
        firstSeenAt: iperf3Servers.firstSeenAt,
      })
      .from(iperf3Servers)
      .where(iperf3Active)
      .orderBy(desc(iperf3Servers.firstSeenAt), desc(iperf3Servers.id))
      .limit(limit),
  ]);

  return merge([...tag("speedtest", speedtest), ...tag("iperf3", iperf3)], (row) => row.firstSeenAt, limit);
}

// Atlas probe status changes in the window: the probe-side counterpart to the monitors' event lists.
export async function getProbeEventCount(since: Date, codes?: readonly string[]) {
  const [row] = await db
    .select({ total: count() })
    .from(atlasProbeEvents)
    .innerJoin(atlasProbes, eq(atlasProbes.id, atlasProbeEvents.probeId))
    .where(and(gte(atlasProbeEvents.occurredAt, since), codes ? inArray(atlasProbes.countryCode, [...codes]) : undefined));
  return row.total;
}

// shortcut: one in-process copy for an hour, so detail pages don't rescan every table; fine for one instance.
let markerCache: { at: number; markers: Promise<{ lat: number; lng: number }[]> } | null = null;

export function getCachedGlobeMarkers() {
  if (!markerCache || Date.now() - markerCache.at > 3600_000) {
    const markers = getGlobeMarkers();
    markerCache = { at: Date.now(), markers };
    markers.catch(() => (markerCache = null));
  }

  return markerCache.markers;
}

// Every service's locations, one dot per 1° cell, for the globes.
async function getGlobeMarkers() {
  const rows = await union(
    db
      .select({ lat: speedtestServers.latitude, lng: speedtestServers.longitude })
      .from(speedtestServers)
      .where(and(isNotNull(speedtestServers.latitude), isNotNull(speedtestServers.longitude))),
    db
      .select({ lat: iperf3Servers.latitude, lng: iperf3Servers.longitude })
      .from(iperf3Servers)
      .where(and(iperf3Active, isNotNull(iperf3Servers.latitude), isNotNull(iperf3Servers.longitude))),
    db
      .select({ lat: atlasProbes.latitude, lng: atlasProbes.longitude })
      .from(atlasProbes)
      .where(and(probeActive, isNotNull(atlasProbes.latitude), isNotNull(atlasProbes.longitude))),
  );

  const cells = new Set(rows.map((row) => `${Math.round(row.lat!)},${Math.round(row.lng!)}`));
  return [...cells].map((cell) => {
    const [lat, lng] = cell.split(",").map(Number);
    return { lat, lng };
  });
}

export type GlobeTrace = { points: { lat: number; lng: number; rtt: number }[] };
export type GlobeEvent = { lat: number; lng: number; health: Health };

// Recent real traceroute paths and status changes for the homepage globe. Paths carry no target, probe or hop names,
// so the globe doesn't reveal what other visitors traced (only /trace/:id links show that).
export async function getGlobeActivity(): Promise<{ traces: GlobeTrace[]; events: GlobeEvent[] }> {
  const since = new Date(Date.now() - 86400_000);
  const located = (table: typeof speedtestServers | typeof iperf3Servers) => and(isNotNull(table.latitude), isNotNull(table.longitude));
  const [runs, speedtest, iperf3] = await Promise.all([
    db.select({ results: atlasMeasurements.results }).from(atlasMeasurements).where(isNotNull(atlasMeasurements.completedAt)).orderBy(desc(atlasMeasurements.requestedAt)).limit(6),
    db
      .select({ lat: speedtestServers.latitude, lng: speedtestServers.longitude, health: speedtestEvents.health, at: speedtestEvents.occurredAt })
      .from(speedtestEvents)
      .innerJoin(speedtestServers, eq(speedtestServers.id, speedtestEvents.serverId))
      .where(and(gte(speedtestEvents.occurredAt, since), located(speedtestServers)))
      .orderBy(desc(speedtestEvents.occurredAt))
      .limit(40),
    db
      .select({ lat: iperf3Servers.latitude, lng: iperf3Servers.longitude, health: iperf3Events.health, at: iperf3Events.occurredAt })
      .from(iperf3Events)
      .innerJoin(iperf3Servers, eq(iperf3Servers.id, iperf3Events.serverId))
      .where(and(gte(iperf3Events.occurredAt, since), located(iperf3Servers)))
      .orderBy(desc(iperf3Events.occurredAt))
      .limit(40),
  ]);

  const events = merge([...speedtest, ...iperf3], (row) => row.at, 40).map((row) => ({ lat: row.lat!, lng: row.lng!, health: row.health }));

  // Two probes per run is enough to show the shape; public probes only, so no Atlas calls on the homepage.
  const results = runs.flatMap((run) => run.results.slice(0, 2));
  const probeIds = results.map((trace) => trace.probeId);
  const probes = probeIds.length ? await db.select({ id: atlasProbes.id, lat: atlasProbes.latitude, lng: atlasProbes.longitude }).from(atlasProbes).where(inArray(atlasProbes.id, probeIds)) : [];
  const stats = results.map(hopStats);
  const addresses = [...new Set(stats.flatMap((hops) => hops.flatMap((hop) => hop.ips)))].filter(isPublicIp);
  // Hops are usually cached from the trace page already; an uncached one gets 2 s before the globe skips it.
  const places = Object.fromEntries(
    await Promise.all(addresses.map(async (address) => [address, await Promise.race([locateIp(address).catch(() => null), new Promise<null>((resolve) => setTimeout(resolve, 2000, null))])] as const)),
  );

  const traces = results.flatMap((trace, index) => {
    const probe = probes.find((row) => row.id === trace.probeId);
    const source = probe?.lat != null && probe.lng != null ? { lat: probe.lat, lng: probe.lng } : null;
    const points = tracePath(stats[index], source, places).map(({ lat, lng, rtt }) => ({ lat, lng, rtt }));
    return points.length > 1 ? [{ points }] : [];
  });

  return { traces, events };
}

type Located = { city: string | null; country: string | null };
const tag = <T extends Located>(service: Service, rows: T[]) => rows.map(({ city, country, ...row }) => ({ ...row, service, place: [city, country].filter(Boolean).join(", ") || "Unknown" }));
const merge = <T>(rows: T[], at: (row: T) => Date, limit: number) => rows.sort((a, b) => at(b).getTime() - at(a).getTime()).slice(0, limit);

const PAGE_SIZE = 10;

// The homepage directory: speedtest servers, iperf3 servers and Atlas probes in one list, with the speedtest table's
// filters and sorting. Each service applies the search to its own fields; probes have no host or city.
// `services` limits the list to those services (none given = all three).
export async function getDirectoryPage(filters: Pick<ServerSearch, "search" | "health" | "ipType" | "country" | "page" | "sort" | "direction"> & { services?: Service[] } = {}) {
  const search = filters.search?.trim().slice(0, 100);
  // An unpicked service keeps its branch of the union but matches nothing, so Postgres skips its table.
  const picked = (service: Service) => (!filters.services?.length || filters.services.includes(service) ? undefined : sql`false`);
  const healthIs = (column: PgColumn) =>
    filters.health === "unknown" ? isNull(column) : filters.health === "online" || filters.health === "degraded" || filters.health === "offline" ? eq(column, filters.health) : undefined;
  const ipIs = (v4: SQL, v6: SQL) => (filters.ipType === "ipv4" ? v4 : filters.ipType === "ipv6" ? v6 : undefined);
  const countryIs = (column: PgColumn) => (filters.country ? eq(column, filters.country) : undefined);

  const asn = Number(/^(?:as\s?)?(\d+)$/i.exec(search ?? "")?.[1]);
  const iperf3Search = search
    ? or(
        ...[iperf3Servers.host, iperf3Servers.provider, iperf3Servers.city, iperf3Servers.country, iperf3Servers.ipv4Address, iperf3Servers.ipv6Address, iperf3Servers.asnName].map((column) =>
          ilike(column, likePattern(search)),
        ),
        Number.isSafeInteger(asn) && asn > 0 && asn <= 2147483647 ? or(eq(iperf3Servers.id, asn), eq(iperf3Servers.asn, asn)) : undefined,
      )
    : undefined;

  const directory = unionAll(
    db
      .select({
        service: sql<Service>`'speedtest'`.as("service"),
        id: speedtestServers.id,
        sponsor: speedtestServers.sponsor,
        host: speedtestServers.host,
        city: sql<string | null>`${speedtestServers.city}`.as("city"),
        country: speedtestServers.country,
        health: speedtestServers.health,
        ipv4: speedtestServers.ipv4,
        ipv6: speedtestServers.ipv6,
        viewCount: sql<number | null>`${speedtestPageViews.viewCount}`.as("view_count"),
      })
      .from(speedtestServers)
      .leftJoin(speedtestPageViews, eq(speedtestServers.id, speedtestPageViews.serverId))
      .where(and(picked("speedtest"), ...speedtestConditions({ search, health: filters.health, ipType: filters.ipType, country: filters.country }))),
    db
      .select({
        service: sql<Service>`'iperf3'`,
        id: iperf3Servers.id,
        sponsor: sql<string>`coalesce(${iperf3Servers.provider}, ${iperf3Servers.host})`,
        host: sql<string | null>`${iperf3Servers.host}`,
        city: iperf3Servers.city,
        country: sql<string>`coalesce(${iperf3Servers.country}, '')`,
        health: iperf3Servers.health,
        ipv4: sql<boolean>`${iperf3Servers.ipv4Address} is not null`,
        ipv6: sql<boolean>`${iperf3Servers.ipv6Address} is not null`,
        viewCount: sql<number | null>`null::integer`,
      })
      .from(iperf3Servers)
      .where(
        and(
          picked("iperf3"),
          isNull(iperf3Servers.retiredAt),
          iperf3Search,
          healthIs(iperf3Servers.health),
          ipIs(isNotNull(iperf3Servers.ipv4Address), isNotNull(iperf3Servers.ipv6Address)),
          countryIs(iperf3Servers.country),
        ),
      ),
    db
      .select({
        service: sql<Service>`'probe'`,
        id: atlasProbes.id,
        sponsor: sql<string>`coalesce(${atlasProbes.description}, 'Atlas probe ' || ${atlasProbes.id})`,
        host: sql<string | null>`null::text`,
        city: sql<string | null>`null::text`,
        country: sql<string>`coalesce(${atlasProbes.country}, '')`,
        health: atlasProbes.health,
        ipv4: sql<boolean>`${atlasProbes.prefixV4} is not null`,
        ipv6: sql<boolean>`${atlasProbes.prefixV6} is not null`,
        viewCount: sql<number | null>`null::integer`,
      })
      .from(atlasProbes)
      .where(and(picked("probe"), probeWhere({ search }), healthIs(atlasProbes.health), ipIs(isNotNull(atlasProbes.prefixV4), isNotNull(atlasProbes.prefixV6)), countryIs(atlasProbes.country))),
  ).as("directory");

  const [{ total }] = await db.select({ total: count() }).from(directory);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(filters.page || 1)), pageCount);
  const column = { id: directory.id, sponsor: directory.sponsor, host: directory.host, health: directory.health, location: directory.city }[filters.sort ?? ""];
  const order = column
    ? [filters.direction === "descending" ? desc(column) : asc(column)]
    : [asc(isNull(directory.viewCount)), filters.direction === "ascending" ? asc(directory.viewCount) : desc(directory.viewCount)];
  const servers = await db
    .select()
    .from(directory)
    .orderBy(...order, sql`array_position(array['speedtest', 'iperf3', 'probe'], ${directory.service})`, asc(directory.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return { servers, total, page };
}

export type DirectoryKind = "countries" | "networks" | "sponsors";
const DIRECTORY_PAGE_SIZE = 50;

// Every active endpoint as (key, name, health, service): countries and networks count all three services,
// sponsors are a speedtest idea only. Probe-only networks have no stored AS name.
function directoryEndpoints(kind: DirectoryKind) {
  const speedtest = db
    .select({
      key: sql<string>`${kind === "countries" ? speedtestServers.countryCode : kind === "networks" ? speedtestServers.asn : speedtestServers.sponsor}::text`.as("key"),
      name: sql<string | null>`${kind === "countries" ? speedtestServers.country : kind === "networks" ? speedtestServers.asnName : speedtestServers.sponsor}`.as("name"),
      health: sql<Health>`${speedtestServers.health}`.as("health"),
      service: sql<Service>`'speedtest'`.as("service"),
    })
    .from(speedtestServers)
    .where(kind === "networks" ? isNotNull(speedtestServers.asn) : undefined);
  if (kind === "sponsors") return speedtest.as("endpoints");
  const probeAsn = sql`coalesce(${atlasProbes.asnV4}, ${atlasProbes.asnV6})`;
  return unionAll(
    speedtest,
    db
      .select({
        key: sql<string>`${kind === "countries" ? iperf3Servers.countryCode : iperf3Servers.asn}::text`,
        name: sql<string | null>`${kind === "countries" ? iperf3Servers.country : iperf3Servers.asnName}`,
        health: sql<Health>`${iperf3Servers.health}`,
        service: sql<Service>`'iperf3'`,
      })
      .from(iperf3Servers)
      .where(and(iperf3Active, isNotNull(kind === "countries" ? iperf3Servers.countryCode : iperf3Servers.asn))),
    db
      .select({
        key: sql<string>`${kind === "countries" ? atlasProbes.countryCode : probeAsn}::text`,
        name: sql<string | null>`${kind === "countries" ? atlasProbes.country : sql`null::text`}`,
        health: sql<Health>`${atlasProbes.health}`,
        service: sql<Service>`'probe'`,
      })
      .from(atlasProbes)
      .where(and(probeActive, kind === "countries" ? isNotNull(atlasProbes.countryCode) : sql`${probeAsn} is not null`)),
  ).as("endpoints");
}

// One page of /countries, /networks or /sponsors: groups by endpoint count, with online counts and a per-service breakdown.
export async function getDirectory(kind: DirectoryKind, { search = "", page = 1 }: { search?: string; page?: number }) {
  const endpoints = directoryEndpoints(kind);
  const text = search.trim().slice(0, 100);
  const asn = Number(/^(?:as\s?)?(\d+)$/i.exec(text)?.[1]);
  // A HAVING filter, so a group matched by name keeps the rows (probes) that carry no name.
  const having = text
    ? or(
        ilike(max(endpoints.name), likePattern(text)),
        kind === "countries" ? ilike(endpoints.key, text) : undefined,
        kind === "networks" && Number.isSafeInteger(asn) && asn > 0 && asn <= 2147483647 ? eq(endpoints.key, String(asn)) : undefined,
      )
    : undefined;
  const pageSize = kind === "countries" ? 500 : DIRECTORY_PAGE_SIZE;
  const of = (service: Service) => sql<number>`count(*) filter (where ${endpoints.service} = ${service})`.mapWith(Number);
  const [[{ groups }], health, rows] = await Promise.all([
    db.select({ groups: count() }).from(db.select({ key: endpoints.key }).from(endpoints).groupBy(endpoints.key).having(having).as("groups")),
    db.select({ health: endpoints.health, total: count() }).from(endpoints).groupBy(endpoints.health),
    db
      .select({
        key: endpoints.key,
        name: max(endpoints.name),
        total: count(),
        online: sql<number>`count(*) filter (where ${endpoints.health} = 'online')`.mapWith(Number),
        speedtest: of("speedtest"),
        iperf3: of("iperf3"),
        probe: of("probe"),
      })
      .from(endpoints)
      .groupBy(endpoints.key)
      .having(having)
      .orderBy(desc(count()), endpoints.key)
      .limit(pageSize)
      .offset((Math.max(1, Math.trunc(page)) - 1) * pageSize),
  ]);

  const byHealth = (value: Health) => health.find((row) => row.health === value)?.total ?? 0;
  return {
    rows,
    groups,
    pageCount: Math.max(1, Math.ceil(groups / pageSize)),
    health: { total: health.reduce((sum, row) => sum + row.total, 0), online: byHealth("online"), degraded: byHealth("degraded"), offline: byHealth("offline") },
  };
}

// Every country, network and sponsor page with anything on it, for the sitemap. union drops duplicates across services.
export async function getBrowseLinks() {
  const [countries, asns, sponsors] = await Promise.all([
    union(
      db.select({ code: speedtestServers.countryCode }).from(speedtestServers),
      db
        .select({ code: sql<string>`${iperf3Servers.countryCode}` })
        .from(iperf3Servers)
        .where(and(iperf3Active, isNotNull(iperf3Servers.countryCode))),
      db
        .select({ code: sql<string>`${atlasProbes.countryCode}` })
        .from(atlasProbes)
        .where(and(probeActive, isNotNull(atlasProbes.countryCode))),
    ),
    union(
      db
        .select({ asn: sql<number>`${speedtestServers.asn}` })
        .from(speedtestServers)
        .where(isNotNull(speedtestServers.asn)),
      db
        .select({ asn: sql<number>`${iperf3Servers.asn}` })
        .from(iperf3Servers)
        .where(and(iperf3Active, isNotNull(iperf3Servers.asn))),
      db
        .select({ asn: sql<number>`coalesce(${atlasProbes.asnV4}, ${atlasProbes.asnV6})` })
        .from(atlasProbes)
        .where(and(probeActive, sql`coalesce(${atlasProbes.asnV4}, ${atlasProbes.asnV6}) is not null`)),
    ),
    db.selectDistinct({ sponsor: speedtestServers.sponsor }).from(speedtestServers),
  ]);

  return { countries: countries.map((row) => row.code), asns: asns.map((row) => Number(row.asn)), sponsors: sponsors.map((row) => row.sponsor) };
}
