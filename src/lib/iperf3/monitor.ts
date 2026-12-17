import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { iperf3Checks, iperf3Events, iperf3Servers } from "@/db/schema";
import { bestResult, iperf3Health, iperf3Note, isIperf3Success, portsToCheck } from "@/lib/iperf3/parse";
import { lookupAsn } from "@/lib/network";
import { iperf3Handshake, resolveHost, type Iperf3State } from "@/lib/probe";

// Each handshake briefly holds a single-client daemon, so a server is checked at most every 15 minutes.
const CHECK_INTERVAL_MS = 15 * 60_000;
const BATCH = 50;

// Tries up to three ports of the range, stopping at the first ready daemon.
async function checkIperf3(server: { host: string; portMin: number; portMax: number }) {
  const resolved = await resolveHost(`${server.host}:${server.portMin}`);
  const target = resolved?.ipv4 ?? resolved?.ipv6;
  const ports = portsToCheck(server.portMin, server.portMax);
  if (!target) return { state: "unreachable" as Iperf3State, port: server.portMin, latencyMs: null, ipv4Address: undefined, ipv6Address: undefined };
  const results = [];
  for (const port of ports) {
    const result = { port, ...(await iperf3Handshake(target.address, target.family, port)) };
    results.push(result);
    if (result.state === "ready" || result.state === "unreachable") break;
  }

  return { ...bestResult(results), ipv4Address: resolved?.ipv4?.address, ipv6Address: resolved?.ipv6?.address };
}

// Checks the least-recently-checked servers that are due (never-checked first), like the speedtest monitor.
export async function monitorIperf3({ limit = BATCH, now = new Date() }: { limit?: number; now?: Date } = {}) {
  const batch = await db
    .select()
    .from(iperf3Servers)
    .where(and(isNull(iperf3Servers.retiredAt), or(isNull(iperf3Servers.lastCheckedAt), lt(iperf3Servers.lastCheckedAt, new Date(now.getTime() - CHECK_INTERVAL_MS)))))
    .orderBy(sql`${iperf3Servers.lastCheckedAt} asc nulls first`, iperf3Servers.id)
    .limit(limit);
  let online = 0;
  await Promise.all(
    batch.map(async (server) => {
      const result = await checkIperf3(server);
      const health = iperf3Health(result.state);
      if (health === "online") online++;
      const asn = result.ipv4Address && (server.asn === null || result.ipv4Address !== server.ipv4Address) ? await lookupAsn(result.ipv4Address) : undefined;
      const checkedAt = new Date();
      await db.transaction(async (tx) => {
        await tx.insert(iperf3Checks).values({ serverId: server.id, occurredAt: checkedAt, state: result.state, port: result.port, latencyMs: result.latencyMs });
        await tx.delete(iperf3Checks).where(and(eq(iperf3Checks.serverId, server.id), lt(iperf3Checks.occurredAt, new Date(checkedAt.getTime() - 30 * 86400000))));
        const history = await tx
          .select({ state: iperf3Checks.state })
          .from(iperf3Checks)
          .where(and(eq(iperf3Checks.serverId, server.id), gte(iperf3Checks.occurredAt, new Date(checkedAt.getTime() - 30 * 86400000))));
        if (server.health !== health) await tx.insert(iperf3Events).values({ serverId: server.id, occurredAt: checkedAt, health, note: iperf3Note(result.state, result.port) });
        await tx
          .update(iperf3Servers)
          .set({
            health,
            // undefined leaves the stored address alone when DNS gave no public address.
            ipv4Address: result.ipv4Address,
            ipv6Address: result.ipv6Address,
            ...(asn && { asn: asn.asn, asnName: asn.name }),
            uptime30d: Math.round((1000 * history.filter((check) => isIperf3Success(check.state)).length) / history.length) / 10,
            lastCheckedAt: checkedAt,
          })
          .where(eq(iperf3Servers.id, server.id));
      });
    }),
  );

  return { checked: batch.length, online, unhealthy: batch.length - online };
}
