import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { atlasMeasurements, atlasProbes } from "@/db/schema";
import { atlasFetch } from "@/lib/atlas/client";
import { asn, countryCode } from "@/lib/atlas/parse";
import { atlasProbeSpec, CREDITS_PER_RESULT, TRACES_PER_HOUR, parseTraceResult, sourceLabel, type TraceRequest } from "@/lib/atlas/trace";
import { requireEnv } from "@/lib/env";
import { cachedLookup } from "@/lib/lookupCache";
import { cymruAsName, cymruOrigin, locateIp, type Place } from "@/lib/network";
import { isPublicIp, resolveName } from "@/lib/probe";
import { createLimiter } from "@/lib/rateLimit";
import { SITE_NAME } from "@/lib/site";
import { regionNames } from "@/lib/format";

const perRequester = createLimiter(TRACES_PER_HOUR, 3600_000);
const DEDUPE_MS = 10 * 60_000; // the same trace asked again within this reuses the earlier run
const POLL_MS = 2000; // at most one Atlas poll per run this often, however many people watch it
const GIVE_UP_MS = 10 * 60_000; // probes that haven't reported by then never will
const FAILED = ["Forced to stop", "No suitable probes", "Failed", "Denied"];
type Measurement = typeof atlasMeasurements.$inferSelect;

// Salted hashes: the requester's IP (for the hourly limit) and their trace_visitor cookie (for their own recent list) are never stored raw.
const saltedHash = (value: string) => createHash("sha256").update(requireEnv("REQUESTER_HASH_SALT")).update(value).digest("hex");
export const VISITOR_COOKIE = "trace_visitor";
export const isVisitorId = (value: string | undefined): value is string => !!value && /^[0-9a-f-]{36}$/.test(value);

const startOfUtcDay = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

// Takes the transaction when called inside one, so the budget check sees the locked state.
export async function creditsSpentToday(executor: Pick<typeof db, "select"> = db) {
  const [{ spent }] = await executor
    .select({ spent: sql<number>`coalesce(sum(${atlasMeasurements.credits}), 0)`.mapWith(Number) })
    .from(atlasMeasurements)
    .where(gte(atlasMeasurements.requestedAt, startOfUtcDay()));
  return { spent, cap: Number(requireEnv("ATLAS_DAILY_CREDIT_CAP")) };
}

// Starts a one-off traceroute (ICMP, UDP or TCP; 3 packets per hop) or reuses an identical one from the last 10 minutes.
// Atlas gets the resolved, SSRF-checked IP, never the hostname, so DNS can't be pointed at a private address afterwards.
export async function startTrace(request: TraceRequest, requesterIp: string, visitorId: string): Promise<{ id: number; reused: boolean } | { error: string; status: number }> {
  const family = request.af === 4 ? "IPv4" : "IPv6";
  let targetIp: string | undefined;
  if (isIP(request.target)) {
    if (isIP(request.target) !== request.af || !isPublicIp(request.target)) return { error: "Private, reserved and local addresses can't be traced.", status: 400 };
    targetIp = request.target;
  } else {
    const resolved = await resolveName(request.target);
    targetIp = request.af === 4 ? resolved?.ipv4 : resolved?.ipv6;
    if (!targetIp) return { error: `${request.target} has no public ${family} address.`, status: 400 };
  }

  const credits = request.count * CREDITS_PER_RESULT;
  const { from } = request;

  return db.transaction(async (tx) => {
    // One start at a time, so the dedupe check and the daily budget can't race each other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('atlas-trace'))`);
    const [existing] = await tx
      .select({ id: atlasMeasurements.id })
      .from(atlasMeasurements)
      .where(
        and(
          eq(atlasMeasurements.targetIp, targetIp),
          eq(atlasMeasurements.af, request.af),
          eq(atlasMeasurements.sourceType, from.type),
          eq(atlasMeasurements.sourceValue, from.value),
          eq(atlasMeasurements.requested, request.count),
          eq(atlasMeasurements.protocol, request.protocol),
          request.port === null ? isNull(atlasMeasurements.port) : eq(atlasMeasurements.port, request.port),
          gt(atlasMeasurements.requestedAt, new Date(Date.now() - DEDUPE_MS)),
        ),
      )
      .orderBy(desc(atlasMeasurements.requestedAt))
      .limit(1);
    if (existing) return { id: existing.id, reused: true };

    const { spent, cap } = await creditsSpentToday(tx);
    if (spent + credits > cap) return { error: "Today's traceroute budget is used up. New traces open again at 00:00 UTC.", status: 503 };
    const limited = perRequester(saltedHash(requesterIp));
    if (!limited.allowed) return { error: `You can start 5 traceroutes an hour. Try again in ${Math.ceil(limited.resetSeconds / 60)} minutes.`, status: 429 };

    const response = await atlasFetch("measurements/", {
      method: "POST",
      headers: { authorization: `Key ${requireEnv("ATLAS_API_KEY")}`, "content-type": "application/json" },
      body: JSON.stringify({
        definitions: [
          {
            type: "traceroute",
            af: request.af,
            target: targetIp, // 1 s per packet instead of Atlas's 4 s default: real hops answer well inside it, and a target that drops ICMP
            // (5 silent hops + the final try) then costs ~18 s instead of ~72 s.
            protocol: request.protocol,
            ...(request.port !== null && { port: request.port }),
            packets: 3,
            response_timeout: 1000,
            resolve_on_probe: false,
            description: `${SITE_NAME} traceroute`,
          },
        ],
        probes: [atlasProbeSpec(request)],
        is_oneoff: true,
      }),
    });

    const body = (await response.json().catch(() => null)) as { measurements?: unknown[]; error?: { detail?: string; errors?: { detail?: string }[] } } | null;
    const id = body?.measurements?.[0];
    if (!response.ok || typeof id !== "number") {
      console.error("Atlas refused a traceroute", response.status, JSON.stringify(body?.error ?? body).slice(0, 500));

      // 400s explain themselves ("no probes matching"); anything else is our key, credits or Atlas limits.
      const detail = response.status === 400 ? (body?.error?.errors?.[0]?.detail ?? body?.error?.detail) : undefined;
      return detail
        ? { error: `RIPE Atlas refused this trace: ${String(detail).slice(0, 200)}`, status: 400 }
        : { error: "Traceroutes are paused right now (RIPE Atlas limit reached). Try again later.", status: 503 };
    }

    await tx
      .insert(atlasMeasurements)
      .values({
        id,
        target: request.target,
        targetIp,
        af: request.af,
        sourceType: from.type,
        sourceValue: from.value,
        protocol: request.protocol,
        port: request.port,
        requested: request.count,
        credits,
        requesterHash: saltedHash(requesterIp),
        visitorHash: saltedHash(visitorId),
      });
    return { id, reused: false };
  });
}

export async function getMeasurement(id: number) {
  const [row] = await db.select().from(atlasMeasurements).where(eq(atlasMeasurements.id, id));
  return row;
}

const lastPoll = new Map<number, number>();
const polling = new Map<number, Promise<void>>();

// Pulls new probe results from Atlas while a run is open. Viewers share one poll per run (in memory, per instance).
async function poll(row: Measurement) {
  const [meta, results] = await Promise.all([atlasFetch(`measurements/${row.id}/?fields=status,probes_scheduled`), atlasFetch(`measurements/${row.id}/results/?format=json`)]);

  if (!meta.ok || !results.ok) throw new Error(`Atlas measurement ${row.id} returned ${meta.status}/${results.status}`);
  const { status, probes_scheduled: scheduled } = (await meta.json()) as { status?: { name?: string }; probes_scheduled?: number | null };

  const byProbe = new Map(row.results.map((trace) => [trace.probeId, trace]));
  for (const raw of (await results.json()) as unknown[]) {
    const trace = parseTraceResult(raw);
    if (trace) byProbe.set(trace.probeId, trace);
  }

  const traces = [...byProbe.values()].sort((a, b) => a.probeId - b.probeId);
  const done = traces.length >= (scheduled || row.requested) || FAILED.includes(status?.name ?? "") || Date.now() - row.requestedAt.getTime() > GIVE_UP_MS;
  await db
    .update(atlasMeasurements)
    .set({ results: traces, status: status?.name ?? row.status, probesScheduled: scheduled ?? null, completedAt: done ? new Date() : null })
    .where(eq(atlasMeasurements.id, row.id));
  if (done) lastPoll.delete(row.id);
}

// The run, refreshed from Atlas if it is still open and the last poll is over 2 s old. A finished run never calls Atlas.
export async function refreshMeasurement(id: number) {
  const row = await getMeasurement(id);
  if (!row || row.completedAt) return row;
  if (!polling.has(id) && Date.now() - (lastPoll.get(id) ?? 0) >= POLL_MS) {
    lastPoll.set(id, Date.now());
    const expired = () => Date.now() - row.requestedAt.getTime() > GIVE_UP_MS;
    polling.set(
      id,
      poll(row)
        .catch(async (error) => {
          console.error("Atlas poll failed", error);
          // Atlas keeps failing for this run (deleted, 5xx): close it at the deadline instead of polling forever.
          if (expired())
            await db
              .update(atlasMeasurements)
              .set({ completedAt: new Date() })
              .where(eq(atlasMeasurements.id, id))
              .catch(() => {});
        })
        .finally(() => {
          polling.delete(id);
          if (expired()) lastPoll.delete(id);
        }),
    );
  }

  await polling.get(id);
  return getMeasurement(id);
}

type HopInfo = { place: Place | null; asn: number | null; asName: string | null };
// shortcut: per-process memo on top of the Postgres cache, cleared wholesale at 5k entries; fine for one instance.
const hopInfo = new Map<string, Promise<HopInfo>>();

function describeIp(address: string) {
  if (hopInfo.size > 5000) hopInfo.clear();
  let info = hopInfo.get(address);
  if (!info) {
    const family = isIP(address) as 4 | 6;
    info = Promise.all([locateIp(address), cymruOrigin(address, family)]).then(async ([place, origin]) => ({ place, asn: origin?.asn ?? null, asName: origin ? await cymruAsName(origin.asn) : null }));

    // Failed lookups are not memoised here; cachedLookup already spaces out retries.
    info.catch(() => hopInfo.delete(address));
    hopInfo.set(address, info);
  }

  return info.catch((): HopInfo => ({ place: null, asn: null, asName: null }));
}

type ProbeInfo = { id: number; latitude: number | null; longitude: number | null; description: string | null; country: string | null; asn: number | null; asnV6: number | null; isAnchor: boolean };

// Private probes never reach atlas_probes (the sync lists public ones), but Atlas still publishes their approximate location.
function privateProbe(id: number) {
  return cachedLookup<ProbeInfo>(`atlas:probe:${id}`, 86400, async () => {
    const response = await atlasFetch(`probes/${id}/?fields=geometry,country_code,asn_v4,asn_v6,is_anchor`);
    if (!response.ok) throw new Error(`Atlas probe ${id} returned ${response.status}`);
    const probe = (await response.json()) as { geometry?: { coordinates?: unknown } | null; country_code?: unknown; asn_v4?: unknown; asn_v6?: unknown; is_anchor?: unknown };

    const coordinates = probe.geometry?.coordinates;
    const [longitude, latitude]: unknown[] = Array.isArray(coordinates) ? coordinates : [];
    const code = countryCode(probe.country_code);
    return {
      id,
      latitude: typeof latitude === "number" ? latitude : null,
      longitude: typeof longitude === "number" ? longitude : null,
      description: null,
      country: code ? (regionNames.of(code) ?? null) : null,
      asn: asn(probe.asn_v4),
      asnV6: asn(probe.asn_v6),
      isAnchor: probe.is_anchor === true,
    };
  });
}

// Everything the trace page draws: the run, each probe's path, and where the probes and hops are.
export async function traceView(row: Measurement) {
  const probeIds = row.results.map((trace) => trace.probeId);
  const addresses = [...new Set([row.targetIp, ...row.results.flatMap((trace) => trace.hops.flatMap((hop) => hop.replies.flatMap((reply) => reply.ip ?? [])))])].filter(isPublicIp);
  const [known, infos] = await Promise.all([
    probeIds.length
      ? db
          .select({
            id: atlasProbes.id,
            latitude: atlasProbes.latitude,
            longitude: atlasProbes.longitude,
            description: atlasProbes.description,
            country: atlasProbes.country,
            asn: atlasProbes.asnV4,
            asnV6: atlasProbes.asnV6,
            isAnchor: atlasProbes.isAnchor,
          })
          .from(atlasProbes)
          .where(inArray(atlasProbes.id, probeIds))
      : [],
    Promise.all(addresses.map(async (address) => [address, await describeIp(address)] as const)),
  ]);

  const missing = probeIds.filter((id) => !known.some((probe) => probe.id === id));
  const probes: ProbeInfo[] = [...known, ...(await Promise.all(missing.map((id) => privateProbe(id).catch(() => null)))).filter((probe) => probe !== null)];
  return {
    id: row.id,
    target: row.target,
    targetIp: row.targetIp,
    af: row.af,
    protocol: row.protocol,
    port: row.port,
    requested: row.requested,
    from: {
      type: row.sourceType,
      value: row.sourceValue,
      label: row.sourceType === "country" ? (regionNames.of(row.sourceValue) ?? row.sourceValue) : sourceLabel({ type: row.sourceType, value: row.sourceValue }),
    },
    status: row.status,
    probesScheduled: row.probesScheduled,
    requestedAt: row.requestedAt.toISOString(),
    completed: row.completedAt !== null,
    results: row.results,
    probes: Object.fromEntries(probes.map((probe) => [probe.id, { ...probe, asn: row.af === 6 ? probe.asnV6 : probe.asn }])),
    hops: Object.fromEntries(infos),
  };
}

export type TraceView = Awaited<ReturnType<typeof traceView>>;

// This browser's own runs only (matched by its trace_visitor cookie), so nobody sees what others traced.
// shortcut: a run reused from someone else's identical request stays in their list, not this visitor's.
export async function recentTraces(visitorId: string | undefined, limit = 8) {
  if (!isVisitorId(visitorId)) return [];
  return db
    .select({
      id: atlasMeasurements.id,
      target: atlasMeasurements.target,
      sourceType: atlasMeasurements.sourceType,
      sourceValue: atlasMeasurements.sourceValue,
      requestedAt: atlasMeasurements.requestedAt,
      results: sql<number>`jsonb_array_length(${atlasMeasurements.results})`.mapWith(Number),
    })
    .from(atlasMeasurements)
    .where(and(eq(atlasMeasurements.visitorHash, saltedHash(visitorId)), isNotNull(atlasMeasurements.completedAt)))
    .orderBy(desc(atlasMeasurements.requestedAt))
    .limit(limit);
}
