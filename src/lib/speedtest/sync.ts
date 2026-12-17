import { sql } from "drizzle-orm";
import { db } from "@/db";
import { speedtestServers } from "@/db/schema";
import { fetchCityCoordinates } from "@/lib/coordinates";
import { requireEnv } from "@/lib/env";
import { monitorServers } from "@/lib/speedtest/monitor";

export function parseFinder(data: unknown) {
  const feed = data as { countries?: Record<string, unknown>; paths?: unknown[]; rows?: unknown[][] } | null;
  if (!feed || typeof feed !== "object" || !feed.countries || typeof feed.countries !== "object" || !Array.isArray(feed.paths) || !Array.isArray(feed.rows)) {
    throw new Error("Invalid finder feed");
  }

  const seen = new Set<number>();
  return feed.rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 5) throw new Error("Invalid finder row");
    const [id, city, countryCode, sponsor, pathIndex] = row;
    const country = typeof countryCode === "string" ? feed.countries![countryCode] : undefined;
    const sourcePath = typeof pathIndex === "number" ? feed.paths![pathIndex] : undefined;
    if (
      typeof id !== "number" ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      id > 2147483647 ||
      seen.has(id) ||
      typeof city !== "string" ||
      !city ||
      typeof countryCode !== "string" ||
      typeof country !== "string" ||
      !country ||
      typeof sponsor !== "string" ||
      !sponsor ||
      typeof pathIndex !== "number" ||
      !Number.isInteger(pathIndex) ||
      typeof sourcePath !== "string" ||
      !sourcePath.startsWith("/servers/")
    ) {
      throw new Error(`Invalid finder row for server ${id}`);
    }

    seen.add(id);
    return { id, city, countryCode, country, sponsor, sourcePath };
  });
}

export function parseHosts(html: string) {
  const hosts = new Map<number, string>();
  for (const row of html.matchAll(/<tr\s+id="id-(\d+)"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const host = row[2].match(/<td\s+class="host"[^>]*>([^<]+)<\/td>/)?.[1]?.trim();
    if (host && /^[a-z0-9.-]+:\d{1,5}$/i.test(host)) {
      const port = Number(host.slice(host.lastIndexOf(":") + 1));
      if (port > 0 && port <= 65535) hosts.set(Number(row[1]), host);
    }
  }

  return hosts;
}

async function fetchHosts(rows: ReturnType<typeof parseFinder>) {
  const byPath = new Map<string, Set<number>>();
  for (const row of rows) {
    if (!byPath.has(row.sourcePath)) byPath.set(row.sourcePath, new Set());
    byPath.get(row.sourcePath)!.add(row.id);
  }

  const paths = [...byPath];
  // Paths are validated to start with "/servers/", so they always resolve on the configured source.
  const sourceUrl = requireEnv("SPEEDTEST_SOURCE_URL");
  const hosts = new Map<number, string>();
  let next = 0;
  let pagesFailed = 0;
  await Promise.all(
    Array.from({ length: Math.min(12, paths.length) }, async () => {
      while (next < paths.length) {
        const [path, ids] = paths[next++];
        try {
          const response = await fetch(new URL(path, sourceUrl), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });

          if (!response.ok) throw new Error(`Listing returned ${response.status}`);
          for (const [id, host] of parseHosts(await response.text())) {
            if (ids.has(id)) hosts.set(id, host);
          }
        } catch {
          pagesFailed++;
        }
      }
    }),
  );

  return { hosts, pagesFailed };
}

export async function syncServers(data: unknown) {
  const rows = parseFinder(data);
  if (!rows.length) throw new Error("Finder feed is empty");
  const [hostResult, coordinateResult] = await Promise.allSettled([fetchHosts(rows), fetchCityCoordinates(rows)]);
  if (hostResult.status === "rejected") throw hostResult.reason;
  const { hosts, pagesFailed } = hostResult.value;
  const coordinates = coordinateResult.status === "fulfilled" ? coordinateResult.value : new Map<number, { latitude: number; longitude: number }>();
  const existing = new Map((await db.select({ id: speedtestServers.id, host: speedtestServers.host }).from(speedtestServers)).map((server) => [server.id, server.host]));

  const newHostIds = rows.filter((row) => hosts.has(row.id) && !existing.get(row.id)).map((row) => row.id);

  await db.transaction(async (tx) => {
    for (let start = 0; start < rows.length; start += 1000) {
      await tx
        .insert(speedtestServers)
        .values(
          rows
            .slice(start, start + 1000)
            .map((row) => ({ ...row, host: hosts.get(row.id) ?? null, latitude: coordinates.get(row.id)?.latitude ?? null, longitude: coordinates.get(row.id)?.longitude ?? null })),
        )
        .onConflictDoUpdate({
          target: speedtestServers.id,
          set: {
            city: sql`excluded.city`,
            countryCode: sql`excluded.country_code`,
            country: sql`excluded.country`,
            sponsor: sql`excluded.sponsor`,
            sourcePath: sql`excluded.source_path`,
            host: sql`coalesce(excluded.host, ${speedtestServers.host})`,
            latitude: coordinateResult.status === "fulfilled" ? sql`excluded.latitude` : sql`${speedtestServers.latitude}`,
            longitude: coordinateResult.status === "fulfilled" ? sql`excluded.longitude` : sql`${speedtestServers.longitude}`,
            lastImportedAt: new Date(),
          },
        });
    }
  });

  let newlyChecked = 0;
  let monitoringFailed = false;
  try {
    newlyChecked = (await monitorServers({ ids: newHostIds.slice(0, 100) })).checked;
  } catch (error) {
    console.error("New server monitoring failed", error);
    monitoringFailed = true;
  }

  return {
    synced: rows.length,
    hostsFound: hosts.size,
    pagesFailed,
    coordinatesFound: coordinates.size,
    geocodingFailed: coordinateResult.status === "rejected",
    newlyChecked,
    queuedForMonitoring: newHostIds.length - newlyChecked,
    monitoringFailed,
  };
}
