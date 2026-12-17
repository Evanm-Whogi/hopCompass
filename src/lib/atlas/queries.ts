import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, lt, or, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { atlasProbeEvents, atlasProbes } from "@/db/schema";
import { probeWorks } from "@/lib/atlas/parse";
import { summarizeDailyIntervals, windowStart } from "@/lib/dailyHealth";
import type { MapServer } from "@/lib/discover";
import { cymruAsName } from "@/lib/network";
import { likePattern } from "@/lib/search";

export const PROBE_PAGE_SIZE = 25;

export type ProbeSearch = { search?: string; country?: string; asn?: number; status?: string; anchor?: boolean; page?: number };

export type Probe = typeof atlasProbes.$inferSelect;

const active = inArray(atlasProbes.status, ["connected", "disconnected"]);

// Search matches description, country, prefix and tags; a number matches the probe id or either ASN ("AS3320" works too).
export function probeWhere(filters: ProbeSearch) {
  const conditions: SQL[] = [active];
  const search = filters.search?.trim().slice(0, 100);
  if (search) {
    const number = Number(/^(?:as\s?)?(\d+)$/i.exec(search)?.[1]);
    const id = Number.isSafeInteger(number) && number > 0 && number <= 2147483647 ? number : null;
    conditions.push(
      or(
        ilike(atlasProbes.description, likePattern(search)),
        ilike(atlasProbes.country, likePattern(search)),
        ilike(atlasProbes.prefixV4, likePattern(search)),
        ilike(atlasProbes.prefixV6, likePattern(search)),
        sql`${search.toLowerCase()} = any(${atlasProbes.tags})`,
        id === null ? undefined : or(eq(atlasProbes.id, id), eq(atlasProbes.asnV4, id), eq(atlasProbes.asnV6, id)),
      )!,
    );
  }

  if (filters.country && /^[A-Z]{2}$/.test(filters.country)) conditions.push(eq(atlasProbes.countryCode, filters.country));
  if (filters.asn) conditions.push(or(eq(atlasProbes.asnV4, filters.asn), eq(atlasProbes.asnV6, filters.asn))!);
  if (filters.status === "connected" || filters.status === "disconnected") conditions.push(eq(atlasProbes.status, filters.status));
  if (filters.anchor) conditions.push(eq(atlasProbes.isAnchor, true));
  return and(...conditions);
}

export async function getProbePage(filters: ProbeSearch = {}) {
  const where = probeWhere(filters);
  const [{ total }] = await db.select({ total: count() }).from(atlasProbes).where(where);
  const pageCount = Math.max(1, Math.ceil(total / PROBE_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(filters.page || 1)), pageCount);
  const probes = await db
    .select({
      id: atlasProbes.id,
      status: atlasProbes.status,
      statusSince: atlasProbes.statusSince,
      health: atlasProbes.health,
      isAnchor: atlasProbes.isAnchor,
      asnV4: atlasProbes.asnV4,
      asnV6: atlasProbes.asnV6,
      country: atlasProbes.country,
      countryCode: atlasProbes.countryCode,
      description: atlasProbes.description,
    })
    .from(atlasProbes)
    .where(where)
    .orderBy(desc(atlasProbes.isAnchor), asc(atlasProbes.id))
    .limit(PROBE_PAGE_SIZE)
    .offset((page - 1) * PROBE_PAGE_SIZE);
  return { probes, total, page, pageCount };
}

export async function getProbeSummary() {
  const [[totals], countries] = await Promise.all([
    db
      .select({
        connected: sql<number>`count(*) filter (where ${atlasProbes.status} = 'connected')`.mapWith(Number),
        disconnected: sql<number>`count(*) filter (where ${atlasProbes.status} = 'disconnected')`.mapWith(Number),
        anchors: sql<number>`count(*) filter (where ${atlasProbes.isAnchor})`.mapWith(Number),
        countryCount: sql<number>`count(distinct ${atlasProbes.countryCode})`.mapWith(Number),
      })
      .from(atlasProbes)
      .where(active),
    db
      .select({ code: atlasProbes.countryCode, name: atlasProbes.country, total: count() })
      .from(atlasProbes)
      .where(and(active, isNotNull(atlasProbes.countryCode)))
      .groupBy(atlasProbes.countryCode, atlasProbes.country)
      .orderBy(desc(count()), atlasProbes.country),
  ]);

  return { ...totals, countries: countries.map((row) => ({ code: row.code!, name: row.name ?? row.code!, total: row.total })) };
}

// cache(): generateMetadata and the page share one query per request.
export const getProbe = cache(async (id: number) => {
  const [probe] = await db.select().from(atlasProbes).where(eq(atlasProbes.id, id));
  return probe;
});

export function getProbeEvents(id: number, limit = 10) {
  return db.select().from(atlasProbeEvents).where(eq(atlasProbeEvents.probeId, id)).orderBy(desc(atlasProbeEvents.occurredAt), desc(atlasProbeEvents.id)).limit(limit);
}

// 30 daily bars from the ledger: every change inside the window plus the last one before it (the state the window starts in).
export async function getProbeDailyHealth(id: number, now = new Date()) {
  const start = windowStart(now);
  const fields = { occurredAt: atlasProbeEvents.occurredAt, health: atlasProbeEvents.health };
  const [inside, before] = await Promise.all([
    db
      .select(fields)
      .from(atlasProbeEvents)
      .where(and(eq(atlasProbeEvents.probeId, id), sql`${atlasProbeEvents.occurredAt} >= ${start}`)),
    db
      .select(fields)
      .from(atlasProbeEvents)
      .where(and(eq(atlasProbeEvents.probeId, id), lt(atlasProbeEvents.occurredAt, start)))
      .orderBy(desc(atlasProbeEvents.occurredAt))
      .limit(1),
  ]);

  return summarizeDailyIntervals([...before, ...inside], now);
}

// AS names come from Team Cymru DNS (cached in lookup_cache by cymruAsName), only for the probe being shown.
export const getAsName = cache((asn: number) => cymruAsName(asn));

// Active probes as Discover points. Probes have no city or host; ipv4/ipv6 come from Atlas's "IPv4/IPv6 works" system tags.
// shortcut: ~17k points, so Discover only fetches these when the Atlas probes layer is ticked; tile them if the map gets slow.
export async function getProbeMapPoints(): Promise<MapServer[]> {
  const rows = await db
    .select({
      id: atlasProbes.id,
      health: atlasProbes.health,
      isAnchor: atlasProbes.isAnchor,
      asnV4: atlasProbes.asnV4,
      asnV6: atlasProbes.asnV6,
      country: atlasProbes.country,
      description: atlasProbes.description,
      tags: atlasProbes.tags,
      latitude: atlasProbes.latitude,
      longitude: atlasProbes.longitude,
    })
    .from(atlasProbes)
    .where(active)
    .orderBy(atlasProbes.id);
  return rows.map((probe) => ({
    service: "probe",
    id: probe.id,
    city: "",
    country: probe.country ?? "Unknown",
    sponsor: probe.description ?? `${probe.isAnchor ? "Anchor" : "Probe"} #${probe.id}`,
    host: null,
    health: probe.health,
    ipv4: probeWorks(probe.tags, 4),
    ipv6: probeWorks(probe.tags, 6),
    tls: null,
    ipv4Address: null,
    ipv6Address: null,
    asn: probe.asnV4 ?? probe.asnV6,
    asnName: null,
    latitude: probe.latitude,
    longitude: probe.longitude,
  }));
}
