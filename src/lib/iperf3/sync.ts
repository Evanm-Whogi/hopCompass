import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { iperf3Events, iperf3Servers, speedtestServers } from "@/db/schema";
import { fetchCityCoordinates } from "@/lib/coordinates";
import { requireEnv } from "@/lib/env";
import { isIperf3Success, parseIperf3List } from "@/lib/iperf3/parse";
import { concurrencyLimit } from "@/lib/lookupCache";
import { iperf3Handshake, resolveHost } from "@/lib/probe";

// Imports the public iperf3 list. Listed rows win over scanned ones on the same host and port (richer data);
// listed rows that drop off the list are retired, and come back if they reappear.
export async function syncIperf3List() {
  const response = await fetch(requireEnv("IPERF3_SOURCE_URL"), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });

  if (!response.ok) throw new Error(`iperf3 list returned ${response.status}`);
  const { rows, skipped } = parseIperf3List(await response.json());
  const syncStart = new Date();

  // Geocode only servers new to the table (GeoNames is a large download); a failure keeps going without coordinates.
  // shortcut: a listed city that changes later keeps its old coordinates; re-geocode on city change if lists start moving servers.
  const known = new Set((await db.select({ host: iperf3Servers.host, portMin: iperf3Servers.portMin }).from(iperf3Servers)).map((row) => `${row.host}:${row.portMin}`));

  // id is the row's index in `rows`, which is how coordinates are looked up below.
  const toLocate = rows.flatMap((row, id) => (row.city && row.countryCode && !known.has(`${row.host}:${row.portMin}`) ? [{ id, city: row.city, countryCode: row.countryCode }] : []));

  let coordinates = new Map<number, { latitude: number; longitude: number }>();
  let geocodingFailed = false;
  if (toLocate.length) {
    try {
      coordinates = await fetchCityCoordinates(toLocate);
    } catch (error) {
      console.error("iperf3 geocoding failed", error);
      geocodingFailed = true;
    }
  }

  const result = await db.transaction(async (tx) => {
    const upserted = await tx
      .insert(iperf3Servers)
      .values(
        rows.map((row, id) => ({ ...row, source: "list" as const, latitude: coordinates.get(id)?.latitude ?? null, longitude: coordinates.get(id)?.longitude ?? null, lastSeenInSourceAt: syncStart })),
      )
      .onConflictDoUpdate({
        target: [iperf3Servers.host, iperf3Servers.portMin],
        set: {
          source: "list",
          portMax: sql`excluded.port_max`,
          options: sql`excluded.options`,
          capacity: sql`excluded.capacity`,
          provider: sql`excluded.provider`,
          countryCode: sql`excluded.country_code`,
          country: sql`excluded.country`,
          city: sql`excluded.city`,
          latitude: sql`coalesce(excluded.latitude, ${iperf3Servers.latitude})`,
          longitude: sql`coalesce(excluded.longitude, ${iperf3Servers.longitude})`,
          lastSeenInSourceAt: syncStart,
          retiredAt: null,
        },
        // xmax = 0 only for freshly inserted rows, so new servers get an "added" event.
      })
      .returning({ id: iperf3Servers.id, inserted: sql<boolean>`xmax = 0` });
    const added = upserted.filter((row) => row.inserted);
    if (added.length) await tx.insert(iperf3Events).values(added.map((row) => ({ serverId: row.id, occurredAt: syncStart, health: null, note: "Added from the public iperf3 server list" })));
    const retired = await tx
      .update(iperf3Servers)
      .set({ retiredAt: syncStart })
      .where(and(eq(iperf3Servers.source, "list"), isNull(iperf3Servers.retiredAt), lt(iperf3Servers.lastSeenInSourceAt, syncStart)))
      .returning({ id: iperf3Servers.id });
    if (retired.length) await tx.insert(iperf3Events).values(retired.map((row) => ({ serverId: row.id, occurredAt: syncStart, health: null, note: "Removed from the public iperf3 server list" })));
    return { added: added.length, retired: retired.length };
  });

  return { listed: rows.length, skipped, ...result, geocoded: coordinates.size, geocodingFailed };
}

// Weekly: handshakes port 5201 on every online speedtest host and records the ones running iperf3 as iperf3 servers of their own.
// Location and operator are copied from the speedtest row at discovery time; nothing links the two afterwards.
// shortcut: scanned servers are never retired, only marked offline by the monitor; retire after N weeks unanswered if they pile up.
export async function scanSpeedtestHosts() {
  // Lowercased like the stored iperf3 host, so two spellings of one host can't collide in the upsert below.
  const hostName = sql<string>`lower(split_part(${speedtestServers.host}, ':', 1))`;
  const hosts = await db
    .selectDistinctOn([hostName], {
      name: hostName,
      sponsor: speedtestServers.sponsor,
      countryCode: speedtestServers.countryCode,
      country: speedtestServers.country,
      city: speedtestServers.city,
      latitude: speedtestServers.latitude,
      longitude: speedtestServers.longitude,
    })
    .from(speedtestServers)
    .where(and(isNotNull(speedtestServers.host), eq(speedtestServers.health, "online")))
    .orderBy(hostName, speedtestServers.id);
  const slot = concurrencyLimit(50);
  const found = (
    await Promise.all(
      hosts.map((host) =>
        slot(async () => {
          const resolved = await resolveHost(`${host.name}:5201`);
          const target = resolved?.ipv4 ?? resolved?.ipv6;
          if (!target) return null;
          return isIperf3Success((await iperf3Handshake(target.address, target.family)).state) ? host : null;
        }),
      ),
    )
  ).filter((host) => host !== null);
  if (!found.length) return { scanned: hosts.length, found: 0, added: 0 };

  const now = new Date();
  const added = await db.transaction(async (tx) => {
    const upserted = await tx
      .insert(iperf3Servers)
      .values(
        found.map((host) => ({
          host: host.name,
          portMin: 5201,
          portMax: 5201,
          source: "speedtest_scan" as const,
          provider: host.sponsor,
          countryCode: host.countryCode,
          country: host.country,
          city: host.city,
          latitude: host.latitude,
          longitude: host.longitude,
          lastSeenInSourceAt: now,
        })),
      )
      .onConflictDoUpdate({ target: [iperf3Servers.host, iperf3Servers.portMin], set: { lastSeenInSourceAt: now } })
      .returning({ id: iperf3Servers.id, inserted: sql<boolean>`xmax = 0` });
    const fresh = upserted.filter((row) => row.inserted);
    if (fresh.length)
      await tx.insert(iperf3Events).values(fresh.map((row) => ({ serverId: row.id, occurredAt: now, health: null, note: "Found answering iperf3 on port 5201 while scanning speedtest hosts" })));
    return fresh.length;
  });

  return { scanned: hosts.length, found: found.length, added };
}
