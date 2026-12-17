import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import { db } from "@/db";
import { iperf3Checks, iperf3Events, iperf3Servers } from "@/db/schema";
import { summarizeChecks, summarizeDailyChecks, windowStart } from "@/lib/dailyHealth";
import type { Health, MapServer } from "@/lib/discover";
import { isIperf3Success } from "@/lib/iperf3/parse";

const listFields = {
  id: iperf3Servers.id,
  host: iperf3Servers.host,
  portMin: iperf3Servers.portMin,
  portMax: iperf3Servers.portMax,
  source: iperf3Servers.source,
  options: iperf3Servers.options,
  capacity: iperf3Servers.capacity,
  provider: iperf3Servers.provider,
  countryCode: iperf3Servers.countryCode,
  country: iperf3Servers.country,
  city: iperf3Servers.city,
  ipv4Address: iperf3Servers.ipv4Address,
  ipv6Address: iperf3Servers.ipv6Address,
  asn: iperf3Servers.asn,
  asnName: iperf3Servers.asnName,
  health: iperf3Servers.health,
  uptime30d: iperf3Servers.uptime30d,
  latitude: iperf3Servers.latitude,
  longitude: iperf3Servers.longitude,
};

export type Iperf3ListItem = Awaited<ReturnType<typeof getIperf3Servers>>[number];
export type Iperf3Server = typeof iperf3Servers.$inferSelect;

// The whole active directory: a few hundred rows, so the list page filters in the browser like the Discover map.
// countryCode or asn scope it for the country and network pages.
export function getIperf3Servers(scope: { countryCode?: string; asn?: number } = {}) {
  return db
    .select(listFields)
    .from(iperf3Servers)
    .where(and(isNull(iperf3Servers.retiredAt), scope.countryCode ? eq(iperf3Servers.countryCode, scope.countryCode) : undefined, scope.asn ? eq(iperf3Servers.asn, scope.asn) : undefined))
    .orderBy(asc(iperf3Servers.country), asc(iperf3Servers.city), iperf3Servers.id);
}

// Header numbers and top lists, computed from the list the page already loaded.
export function summarizeIperf3(servers: Iperf3ListItem[]) {
  const count = (key: (server: Iperf3ListItem) => string | null) => {
    const totals = new Map<string, number>();
    for (const server of servers) {
      const value = key(server);
      if (value) totals.set(value, (totals.get(value) ?? 0) + 1);
    }

    return [...totals]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([name, total]) => ({ name, total }));
  };

  const byHealth = (value: Health) => servers.filter((server) => server.health === value).length;
  return {
    total: servers.length,
    health: { online: byHealth("online"), degraded: byHealth("degraded"), offline: byHealth("offline"), notChecked: byHealth(null) },
    countries: count((server) => server.countryCode && `${server.countryCode}|${server.country}`).map(({ name, total }) => ({ code: name.split("|")[0], name: name.split("|")[1], total })),
    providers: count((server) => server.provider),
    asns: count((server) => (server.asn === null ? null : `${server.asn}|${server.asnName ?? ""}`)).map(({ name, total }) => ({
      asn: Number(name.split("|")[0]),
      name: name.split("|")[1] || null,
      total,
    })),
  };
}

// cache(): generateMetadata and the page share one query per request.
export const getIperf3Server = cache(async (id: number) => {
  const [server] = await db.select().from(iperf3Servers).where(eq(iperf3Servers.id, id));
  return server;
});

export function getIperf3Events(id: number, limit = 10) {
  return db.select().from(iperf3Events).where(eq(iperf3Events.serverId, id)).orderBy(desc(iperf3Events.occurredAt)).limit(limit);
}

// Same 30-day bars and latency windows as speedtest; ready and busy count as passed checks.
export async function getIperf3DailyHealth(id: number) {
  const today = new Date();
  const start = windowStart(today);
  const rows = await db
    .select({ occurredAt: iperf3Checks.occurredAt, state: iperf3Checks.state, latencyMs: iperf3Checks.latencyMs, port: iperf3Checks.port })
    .from(iperf3Checks)
    .where(and(eq(iperf3Checks.serverId, id), gte(iperf3Checks.occurredAt, start)))
    .orderBy(desc(iperf3Checks.occurredAt));
  const checks = rows.map((row) => ({ ...row, success: isIperf3Success(row.state) }));
  return { days: summarizeDailyChecks(checks, today), ...summarizeChecks(checks, today), latest: rows[0] ?? null };
}

// iperf3 servers as Discover map points. The monitor handshakes the IPv4 address when there is one, else IPv6,
// so only that family's reachability is known; the other stays null (not checked).
export async function getIperf3MapServers(): Promise<MapServer[]> {
  return (await getIperf3Servers()).map((server) => {
    const reachable = server.health === null ? null : server.health !== "offline";
    return {
      service: "iperf3",
      id: server.id,
      city: server.city ?? "Unknown",
      country: server.country ?? "Unknown",
      sponsor: server.provider ?? server.host,
      host: `${server.host}:${server.portMin}`,
      health: server.health,
      ipv4: server.ipv4Address ? reachable : null,
      ipv6: !server.ipv4Address && server.ipv6Address ? reachable : null,
      tls: null,
      ipv4Address: server.ipv4Address,
      ipv6Address: server.ipv6Address,
      asn: server.asn,
      asnName: server.asnName,
      latitude: server.latitude,
      longitude: server.longitude,
    };
  });
}
