// Pure parsing of the RIPE Atlas probe API (/api/v2/probes/), kept free of database imports so it is easy to test.
import { regionNames } from "@/lib/format";

export type ParsedProbe = {
  id: number;
  status: "connected" | "disconnected";
  statusSince: Date;
  isAnchor: boolean;
  asnV4: number | null;
  asnV6: number | null;
  prefixV4: string | null;
  prefixV6: string | null;
  countryCode: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  tags: string[];
  firstConnectedAt: Date | null;
};

export const asn = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 4294967295 ? value : null);
export const countryCode = (value: unknown) => (typeof value === "string" && /^[A-Z]{2}$/i.test(value) ? value.toUpperCase() : null);
const prefix = (value: unknown) => (typeof value === "string" && /^[0-9a-f.:]+\/\d{1,3}$/i.test(value) ? value : null);
const epoch = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? new Date(value * 1000) : null);

// Status ids: 1 Connected, 2 Disconnected (3 Abandoned, 4 Written Off are never requested). Returns null for anything unusable.
export function parseProbe(raw: unknown): ParsedProbe | null {
  const probe = raw as Record<string, unknown> | null;
  const id = probe?.id;
  const statusId = (probe?.status as { id?: unknown } | undefined)?.id;
  const statusSince = epoch(probe?.status_since);
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || (statusId !== 1 && statusId !== 2) || !statusSince) return null;
  const coordinates = (probe?.geometry as { coordinates?: unknown } | undefined)?.coordinates;
  const [longitude, latitude]: unknown[] = Array.isArray(coordinates) ? coordinates : [];
  const located = typeof latitude === "number" && typeof longitude === "number" && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const code = countryCode(probe?.country_code);
  const tags = Array.isArray(probe?.tags) ? probe.tags.flatMap((tag) => (typeof tag?.slug === "string" && /^[a-z0-9-]{1,80}$/.test(tag.slug) ? [tag.slug] : [])).slice(0, 50) : [];
  return {
    id,
    status: statusId === 1 ? "connected" : "disconnected",
    statusSince,
    isAnchor: probe?.is_anchor === true,
    asnV4: asn(probe?.asn_v4),
    asnV6: asn(probe?.asn_v6),
    prefixV4: prefix(probe?.prefix_v4),
    prefixV6: prefix(probe?.prefix_v6),
    countryCode: code,
    country: code ? (regionNames.of(code) ?? null) : null,
    latitude: located ? latitude : null,
    longitude: located ? longitude : null,
    description: typeof probe?.description === "string" && probe.description.trim() ? probe.description.trim().slice(0, 200) : null,
    tags,
    firstConnectedAt: epoch(probe?.first_connected),
  };
}

export const probeHealth = (status: ParsedProbe["status"]) => (status === "connected" ? ("online" as const) : ("offline" as const));

export function probeNote(status: ParsedProbe["status"], first: boolean) {
  return first
    ? status === "connected"
      ? "First seen here: connected to RIPE Atlas"
      : "First seen here: disconnected from RIPE Atlas"
    : status === "connected"
      ? "Probe connected to RIPE Atlas"
      : "Probe disconnected from RIPE Atlas";
}

// Atlas's own "system" tags say whether IPv4/IPv6 measurements work from the probe.
export const probeWorks = (tags: string[], family: 4 | 6) => tags.includes(`system-ipv${family}-works`);
