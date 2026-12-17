import { and, asc, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { speedtestChecks, speedtestEvents, speedtestServers } from "@/db/schema";
import { lookupAsn } from "@/lib/network";
import { connectOnce, parseVersion, readBanner, readCertificate, resolveHost } from "@/lib/probe";
import { pruneLookupCache } from "@/lib/lookupCache";

async function probeHost(host: string) {
  const resolved = await resolveHost(host);
  if (!resolved) return { ipv4: false, ipv6: false, tls: false, version: undefined, certExpiresAt: undefined, latencyMs: null };
  const { name, port, ipv4, ipv6 } = resolved;
  const [v4, v6] = await Promise.all([ipv4 ? connectOnce(ipv4.address, port, 4) : null, ipv6 ? connectOnce(ipv6.address, port, 6) : null]);

  // Only read TLS and the banner on an address that accepted TCP, so offline hosts cost no extra timeout.
  // The certificate read doubles as the TLS check: `valid` is the verified handshake result.
  const reachable = v4 !== null ? ipv4 : v6 !== null ? ipv6 : undefined;
  const [certificate, banner] = reachable ? await Promise.all([readCertificate(reachable.address, port, name), readBanner(reachable.address, port, reachable.family)]) : [null, null];
  const expires = certificate ? new Date(certificate.validTo) : null;
  return {
    ipv4: v4 !== null,
    ipv6: v6 !== null,
    tls: certificate?.valid ?? false,
    // undefined keeps the stored values when the host was unreachable or the banner unreadable.
    version: parseVersion(banner) ?? undefined,
    certExpiresAt: reachable ? (expires && !Number.isNaN(expires.getTime()) ? expires : null) : undefined,
    ipv4Address: ipv4?.address,
    ipv6Address: ipv6?.address,
    latencyMs: v4 === null ? v6 : v6 === null ? v4 : Math.min(v4, v6),
  };
}

export async function inspectHost(host: string) {
  const resolved = await resolveHost(host);
  if (!resolved) return null;
  const target = resolved.ipv4 ?? resolved.ipv6;
  const [banner, certificate, asn] = await Promise.all([
    target ? readBanner(target.address, resolved.port, target.family) : null,
    target ? readCertificate(target.address, resolved.port, resolved.name) : null,
    resolved.ipv4 ? lookupAsn(resolved.ipv4.address) : null,
  ]);

  return { banner, version: parseVersion(banner), certificate, asn, ipv4: resolved.ipv4?.address ?? null, ipv6: resolved.ipv6?.address ?? null, port: resolved.port };
}

export async function monitorServers(options: { all?: boolean; ids?: number[] } = {}) {
  const fields = { id: speedtestServers.id, host: speedtestServers.host, health: speedtestServers.health, ipv4Address: speedtestServers.ipv4Address, asn: speedtestServers.asn };

  if (options.ids && !options.ids.length) return { checked: 0, online: 0, offline: 0 };
  let batch;
  if (options.ids) {
    batch = [];
    for (let start = 0; start < options.ids.length; start += 1000) {
      batch.push(
        ...(await db
          .select(fields)
          .from(speedtestServers)
          .where(and(isNotNull(speedtestServers.host), inArray(speedtestServers.id, options.ids.slice(start, start + 1000))))
          .orderBy(speedtestServers.id)),
      );
    }
  } else if (options.all) {
    batch = await db.select(fields).from(speedtestServers).where(isNotNull(speedtestServers.host)).orderBy(speedtestServers.id);
  } else {
    const unchecked = await db
      .select(fields)
      .from(speedtestServers)
      .where(and(isNotNull(speedtestServers.host), isNull(speedtestServers.lastCheckedAt)))
      .orderBy(speedtestServers.id)
      .limit(100);
    const checked =
      unchecked.length < 100
        ? await db
            .select(fields)
            .from(speedtestServers)
            .where(and(isNotNull(speedtestServers.host), isNotNull(speedtestServers.lastCheckedAt)))
            .orderBy(asc(speedtestServers.lastCheckedAt), speedtestServers.id)
            .limit(100 - unchecked.length)
        : [];
    batch = [...unchecked, ...checked];
  }

  let online = 0;
  for (let start = 0; start < batch.length; start += 50) {
    await Promise.all(
      batch.slice(start, start + 50).map(async (server) => {
        const result = await probeHost(server.host!);
        const health = result.ipv4 || result.ipv6 ? "online" : "offline";
        // Two DNS queries per lookup, so only when the address is new or the ASN was never found.
        const asn = result.ipv4Address && (server.asn === null || result.ipv4Address !== server.ipv4Address) ? await lookupAsn(result.ipv4Address) : undefined;
        if (health === "online") online++;
        const checkedAt = new Date();
        const cutoff = new Date(checkedAt.getTime() - 30 * 86400000);
        await db.transaction(async (tx) => {
          await tx.insert(speedtestChecks).values({ serverId: server.id, occurredAt: checkedAt, success: health === "online", latencyMs: result.latencyMs });
          await tx.delete(speedtestChecks).where(and(eq(speedtestChecks.serverId, server.id), lt(speedtestChecks.occurredAt, cutoff)));
          const history = await tx.select({ success: speedtestChecks.success }).from(speedtestChecks).where(eq(speedtestChecks.serverId, server.id));
          if (server.health !== health) {
            await tx
              .insert(speedtestEvents)
              .values({
                serverId: server.id,
                occurredAt: checkedAt,
                health,
                note: result.latencyMs === null ? "TCP connection failed from this app" : `TCP connection opened in ${result.latencyMs} ms from this app`,
              });
          }

          await tx
            .update(speedtestServers)
            .set({
              health,
              ipv4: result.ipv4,
              ipv6: result.ipv6,
              tls: result.tls,
              version: result.version,
              certExpiresAt: result.certExpiresAt,
              // undefined leaves the stored address alone when DNS gave no public address.
              ipv4Address: result.ipv4Address,
              ipv6Address: result.ipv6Address,
              ...(asn && { asn: asn.asn, asnName: asn.name }),
              uptime30d: Math.round((1000 * history.filter((check) => check.success).length) / history.length) / 10,
              lastCheckedAt: checkedAt,
            })
            .where(eq(speedtestServers.id, server.id));
        });
      }),
    );
  }

  await pruneLookupCache(); // piggybacks on the per-minute run instead of a job of its own
  return { checked: batch.length, online, offline: batch.length - online };
}
