import { and, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { atlasProbeEvents, atlasProbes } from "@/db/schema";
import { atlasFetch } from "@/lib/atlas/client";
import { parseProbe, probeHealth, probeNote, type ParsedProbe } from "@/lib/atlas/parse";

const PAGE = 500; // the API's maximum page size; larger requests are silently cut to 500
const FIELDS = "id,status,status_since,is_anchor,asn_v4,asn_v6,prefix_v4,prefix_v6,country_code,geometry,description,tags,first_connected";
// A probe missing from one sync may only have changed status mid-sync; it is marked gone after this long unseen.
const GONE_AFTER_MS = 3 * 3600_000;

// Every public connected or disconnected probe, walked with an id cursor (id__gt) so status changes during the walk can't shift pages.
async function fetchActiveProbes() {
  const probes: ParsedProbe[] = [];
  let skipped = 0;
  for (let after = 0; ;) {
    const response = await atlasFetch(`probes/?is_public=true&status__in=1,2&page_size=${PAGE}&id__gt=${after}&fields=${FIELDS}`);

    if (!response.ok) throw new Error(`Atlas probes returned ${response.status}`);
    const { results } = (await response.json()) as { results?: unknown[] };
    if (!Array.isArray(results)) throw new Error("Atlas probes response has no results");
    for (const raw of results) {
      const probe = parseProbe(raw);
      if (probe) probes.push(probe);
      else skipped++;
    }

    const last = (results.at(-1) as { id?: unknown } | undefined)?.id;
    if (results.length < PAGE) break;
    // The cursor must move forward, or the loop would repeat the same page forever.
    if (typeof last !== "number" || last <= after) throw new Error("Atlas probes are not ordered by id");
    after = last;
  }

  return { probes, skipped };
}

// Hourly: upserts every active probe and records status changes in the ledger, dated by Atlas's status_since.
// shortcut: a probe that disconnects and reconnects between two syncs only shows a new status_since, not the outage; poll more often if that matters.
export async function syncAtlasProbes() {
  const { probes, skipped } = await fetchActiveProbes();
  if (!probes.length) throw new Error("Atlas returned no active probes");
  const syncedAt = new Date();
  const known = new Map((await db.select({ id: atlasProbes.id, status: atlasProbes.status }).from(atlasProbes)).map((row) => [row.id, row.status]));

  const events = probes.flatMap((probe) => {
    const previous = known.get(probe.id);
    return previous === probe.status ? [] : [{ probeId: probe.id, occurredAt: probe.statusSince, health: probeHealth(probe.status), note: probeNote(probe.status, previous === undefined) }];
  });

  const gone = await db.transaction(async (tx) => {
    for (let start = 0; start < probes.length; start += 1000) {
      await tx
        .insert(atlasProbes)
        .values(probes.slice(start, start + 1000).map((probe) => ({ ...probe, health: probeHealth(probe.status), lastSyncedAt: syncedAt })))
        .onConflictDoUpdate({
          target: atlasProbes.id,
          set: {
            status: sql`excluded.status`,
            statusSince: sql`excluded.status_since`,
            health: sql`excluded.health`,
            isAnchor: sql`excluded.is_anchor`,
            asnV4: sql`excluded.asn_v4`,
            asnV6: sql`excluded.asn_v6`,
            prefixV4: sql`excluded.prefix_v4`,
            prefixV6: sql`excluded.prefix_v6`,
            countryCode: sql`excluded.country_code`,
            country: sql`excluded.country`,
            latitude: sql`excluded.latitude`,
            longitude: sql`excluded.longitude`,
            description: sql`excluded.description`,
            tags: sql`excluded.tags`,
            firstConnectedAt: sql`excluded.first_connected_at`,
            lastSyncedAt: syncedAt,
          },
        });
    }

    for (let start = 0; start < events.length; start += 1000) await tx.insert(atlasProbeEvents).values(events.slice(start, start + 1000));
    const retired = await tx
      .update(atlasProbes)
      .set({ status: "gone", health: null, statusSince: syncedAt })
      .where(and(inArray(atlasProbes.status, ["connected", "disconnected"]), lt(atlasProbes.lastSyncedAt, new Date(syncedAt.getTime() - GONE_AFTER_MS))))
      .returning({ id: atlasProbes.id });
    if (retired.length)
      await tx
        .insert(atlasProbeEvents)
        .values(retired.map((row) => ({ probeId: row.id, occurredAt: syncedAt, health: null, note: "No longer active on RIPE Atlas (abandoned, written off or made private)" })));
    return retired.length;
  });

  return { active: probes.length, skipped, statusChanges: events.length, gone };
}
