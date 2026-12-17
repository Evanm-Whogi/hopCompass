import { resolveTxt, reverse } from "node:dns/promises";
import { cache } from "react";
import { requireEnv } from "@/lib/env";
import { cachedLookup, concurrencyLimit, requestsToday, SkipLookup } from "@/lib/lookupCache";
import { resolveHost } from "@/lib/probe";

const DAY = 86400;
// RIPEstat asks for registration above 1,000 requests/day and allows 8 concurrent requests per IP.
const RIPE_DAILY_BUDGET = 900;
const ripeSlot = concurrencyLimit(4);
// "Not found" answers are real results (cached as null); anything else is a failure and is retried later.
const noData = (error: unknown) => ["ENOTFOUND", "ENODATA"].includes((error as NodeJS.ErrnoException).code ?? "");

export type Origin = { asn: number; prefix: string; country: string; registry: string; allocated: string };

// Team Cymru origin records look like "<asn> [more asns] | <prefix> | <cc> | <registry> | <allocated>".
// An address can sit in several announced prefixes; keep the most specific one.
export function parseOrigins(records: string[][]): Origin | null {
  let best: Origin | null = null;
  for (const record of records) {
    const [asns, prefix, country, registry, allocated] = record
      .join("")
      .split("|")
      .map((part) => part.trim());
    const asn = Number(asns?.split(" ")[0]);
    if (!Number.isSafeInteger(asn) || asn <= 0 || !prefix?.includes("/")) continue;
    if (!best || Number(prefix.split("/")[1]) > Number(best.prefix.split("/")[1])) best = { asn, prefix, country: country ?? "", registry: registry ?? "", allocated: allocated ?? "" };
  }

  return best;
}

// Reverse-nibble form for ip6.arpa-style zones; isPublicIp has already ruled out mapped IPv4 forms.
export function ipv6Nibbles(address: string) {
  const [head, tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return groups
    .map((group) => group.padStart(4, "0"))
    .join("")
    .split("")
    .reverse()
    .join(".");
}

// Prefix origins move rarely: a week. Shared with the monitor's ASN lookup.
export function cymruOrigin(address: string, family: 4 | 6) {
  return cachedLookup(`cymru:origin:${address}`, 7 * DAY, async () => {
    const zone = requireEnv("ASN_DNS_ZONE");
    const name = family === 4 ? `${address.split(".").reverse().join(".")}.origin.${zone}` : `${ipv6Nibbles(address)}.origin6.${zone}`;
    return parseOrigins(
      await resolveTxt(name).catch((error) => {
        if (noData(error)) return [];
        throw error;
      }),
    );
  });
}

// "<asn> | <cc> | <registry> | <allocated> | <name>"
export function cymruAsName(asn: number) {
  return cachedLookup(`cymru:as:${asn}`, 30 * DAY, async () => {
    const records = await resolveTxt(`AS${asn}.${requireEnv("ASN_DNS_ZONE")}`).catch((error) => {
      if (noData(error)) return [];
      throw error;
    });

    return records[0]?.join("").split("|")[4]?.trim() || null;
  });
}

const ptr = (address: string | null) =>
  address
    ? cachedLookup(`ptr:${address}`, DAY, () =>
        reverse(address).then(
          (names) => names[0] ?? null,
          (error) => {
            if (noData(error)) return null;
            throw error;
          },
        ),
      )
    : null;

// RIPEstat (all registries, no key). Over the daily budget, or on failure, the last stored value (or "—") is shown.
function ripe<T>(path: string, ttlSeconds: number) {
  return cachedLookup<T>(`ripe:${path}`, ttlSeconds, async () => {
    if ((await requestsToday("ripe:")) >= RIPE_DAILY_BUDGET) throw new SkipLookup();
    return ripeSlot(async () => {
      const response = await fetch(`${requireEnv("RIPESTAT_URL")}/${path}`, { signal: AbortSignal.timeout(10000) });

      if (!response.ok) throw new Error(`RIPEstat ${path} returned ${response.status}`);
      return (await response.json()).data as T;
    });
  });
}

type Visibility = { ris_peers_seeing: number; total_ris_peers: number };

type RoutingStatus = { visibility?: { v4?: Visibility; v6?: Visibility }; announced_space?: { v4?: { prefixes: number }; v6?: { prefixes: number } } };

// Operator-entered PeeringDB URLs end up in an href: only http(s), and bare hostnames get a scheme.
export function safeUrl(value: string | undefined) {
  if (!value?.trim()) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value.trim()) ? value.trim() : `http://${value.trim()}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

// PeeringDB, unauthenticated (rate-limited per minute): one request at a time, a daily cap, cached a week.
const PEERINGDB_DAILY_BUDGET = 500;
const peeringdbSlot = concurrencyLimit(1);

export function peeringdbNetwork(asn: number) {
  return cachedLookup(`peeringdb:net:${asn}`, 7 * DAY, async () => {
    if ((await requestsToday("peeringdb:")) >= PEERINGDB_DAILY_BUDGET) throw new SkipLookup();
    return peeringdbSlot(async () => {
      const response = await fetch(`${requireEnv("PEERINGDB_URL")}/net?asn=${asn}&fields=looking_glass,route_server`, { signal: AbortSignal.timeout(10000) });

      if (!response.ok) throw new Error(`PeeringDB AS${asn} returned ${response.status}`);
      const [net] = (await response.json()).data as { looking_glass?: string; route_server?: string }[];
      return { lookingGlass: safeUrl(net?.looking_glass), routeServer: safeUrl(net?.route_server) };
    });
  });
}

type Neighbours = { neighbours?: { asn: number; type: string; power: number }[] };

async function lookupNetwork({ ipv4, ipv6 }: { ipv4: string | null; ipv6: string | null }) {
  const [ptr4, ptr6, origin4, origin6] = await Promise.all([ptr(ipv4), ptr(ipv6), ipv4 ? cymruOrigin(ipv4, 4) : null, ipv6 ? cymruOrigin(ipv6, 6) : null]);

  const origin = origin4 ?? origin6;
  const [operator, prefixStatus, asStatus, neighbours, peeringdb] = origin
    ? await Promise.all([
        cymruAsName(origin.asn),
        ripe<RoutingStatus>(`routing-status/data.json?resource=${encodeURIComponent(origin.prefix)}`, DAY),
        ripe<RoutingStatus>(`routing-status/data.json?resource=AS${origin.asn}`, DAY),
        ripe<Neighbours>(`asn-neighbours/data.json?resource=AS${origin.asn}`, 7 * DAY),
        peeringdbNetwork(origin.asn),
      ])
    : [null, null, null, null, null];
  const visibility = prefixStatus?.visibility?.[origin4 ? "v4" : "v6"];
  return {
    ipv4,
    ipv6,
    ptr4,
    ptr6,
    origin4,
    origin6,
    operator,
    visibility: visibility?.total_ris_peers ? { seeing: visibility.ris_peers_seeing, total: visibility.total_ris_peers } : null,
    announced: asStatus?.announced_space ? { v4: asStatus.announced_space.v4?.prefixes ?? 0, v6: asStatus.announced_space.v6?.prefixes ?? 0 } : null,
    // "left" neighbours appear before the origin in observed AS paths: its upstreams and peers.
    peeringdb,
    upstreams: neighbours?.neighbours
      ? neighbours.neighbours
          .filter((item) => item.type === "left")
          .sort((a, b) => b.power - a.power)
          .map((item) => item.asn)
      : null,
  };
}

// Team Cymru's IP-to-ASN DNS service (cymruOrigin/cymruAsName above).
// shortcut: IPv4 only here, so stored ASNs match earlier imports; cymruOrigin also handles IPv6 if IPv6-only servers matter.
export async function lookupAsn(ipv4: string) {
  const origin = await cymruOrigin(ipv4, 4);
  return origin && { asn: origin.asn, name: await cymruAsName(origin.asn) };
}

// Each lookup inside lookupNetwork is cached on its own (by IP, prefix or ASN), so servers on one network share them.
// host is "name:port"; React cache dedupes calls within one render. Used by every service's detail page.
export const getNetwork = cache(async (host: string) => {
  const resolved = await resolveHost(host);
  return resolved && lookupNetwork({ ipv4: resolved.ipv4?.address ?? null, ipv6: resolved.ipv6?.address ?? null });
});

export type Place = { latitude: number; longitude: number; city: string | null; countryCode: string | null };
const ipmapSlot = concurrencyLimit(4);

// RIPE IPmap places router/infrastructure addresses (traceroute hops) far better than consumer geo-IP. Cached a week;
// callers pass public addresses only (IPmap rejects the rest).
export function locateIp(address: string) {
  return cachedLookup<Place | null>(`ipmap:${address}`, 7 * DAY, () =>
    ipmapSlot(async () => {
      const response = await fetch(`${requireEnv("IPMAP_URL")}/locate/${encodeURIComponent(address)}/best`, { headers: { "user-agent": "network-directory/1.0" }, signal: AbortSignal.timeout(10000) });

      if (!response.ok) throw new Error(`IPmap returned ${response.status}`);
      const { location } = (await response.json()) as { location?: { latitude?: unknown; longitude?: unknown; cityName?: unknown; countryCodeAlpha2?: unknown } | null };

      return typeof location?.latitude === "number" && typeof location.longitude === "number"
        ? {
            latitude: location.latitude,
            longitude: location.longitude,
            city: typeof location.cityName === "string" ? location.cityName : null,
            countryCode: typeof location.countryCodeAlpha2 === "string" ? location.countryCodeAlpha2 : null,
          }
        : null;
    }),
  );
}
