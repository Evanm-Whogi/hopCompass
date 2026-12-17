import { haversineKm } from "./insights";
import { iperf3Href, probeHref, speedtestHref } from "./links";

export type Health = "online" | "degraded" | "offline" | null;
export type Service = "speedtest" | "iperf3" | "probe";
// One map point of any service. Ids repeat across services, so use serverKey() for React keys and maps.
// sponsor is the display name (an iperf3 server's provider or host); ipv4/ipv6/tls are null where a service doesn't check them.
export type MapServer = {
  service: Service;
  id: number;
  city: string;
  country: string;
  sponsor: string;
  host: string | null;
  health: Health;
  ipv4: boolean | null;
  ipv6: boolean | null;
  tls: boolean | null;
  ipv4Address: string | null;
  ipv6Address: string | null;
  asn: number | null;
  asnName: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type DiscoverFilters = { search: string; country: string; services: string[]; health: string[]; ipType: string[]; capabilities: string[] };

// Probes are where traceroutes run from, not servers to test against, so they start unticked (and unloaded).
const defaultServices = ["speedtest", "iperf3"];
const isDefaultServices = (services: string[]) => services.length === defaultServices.length && defaultServices.every((service) => services.includes(service));
export const defaultFilters: DiscoverFilters = { search: "", country: "", services: defaultServices, health: [], ipType: [], capabilities: [] };

// Default services aren't a filter: they don't open the results list or refit the map.
export const isFiltering = (filters: DiscoverFilters) => Object.entries(filters).some(([key, value]) => (key === "services" ? !isDefaultServices(value as string[]) : value.length > 0));
export const serviceOptions = [
  ["speedtest", "Speedtest servers"],
  ["iperf3", "iperf3 servers"],
  ["probe", "Atlas probes"],
] as const;
export const healthOptions = [
  ["online", "Online"],
  ["degraded", "Degraded"],
  ["offline", "Offline"],
  ["unknown", "Not checked"],
] as const;
export const ipTypeOptions = [
  ["ipv4", "IPv4 reachable"],
  ["ipv6", "IPv6 reachable"],
] as const;
export const capabilityOptions = [
  ["port8080", "Port 8080 reachable"],
  ["ipv6Endpoint", "IPv6 endpoint"],
  ["tls", "TLS/HTTPS test"],
  ["multiHost", "Multi-server host"],
] as const;

const hostname = (host: string | null) => host?.replace(/:\d+$/, "").toLowerCase() ?? null;

// Search and country mirror getServerPage's rules. Service checkboxes show exactly what's ticked. Health checkboxes are alternatives (any match, none ticked = all);
// IP type and capability checkboxes are requirements (all must hold).
type SearchParams = Record<string, string | string[] | undefined>;

// Discover's state in the query string, so a filtered view can be bookmarked or shared.
// Unknown list values are dropped; the user's coordinates are never put in the URL, only near=1.
export function parseDiscoverParams(params: SearchParams) {
  const one = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.slice(0, 100) : "";
  };

  const list = (key: string, options: readonly (readonly [string, string])[]) =>
    one(key)
      .split(",")
      .filter((value) => options.some(([option]) => option === value));
  const filters: DiscoverFilters = {
    search: one("search"),
    country: one("country"),
    services: params.services === undefined ? defaultServices : list("services", serviceOptions),
    health: list("health", healthOptions),
    ipType: list("ipType", ipTypeOptions),
    capabilities: list("capabilities", capabilityOptions),
  };

  return { filters, near: one("near") === "1" };
}

export function toDiscoverQuery(filters: DiscoverFilters, near: boolean) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    const text = Array.isArray(value) ? value.join(",") : value.trim();
    // Services are kept even when empty ("services="), since no param means the default services.
    if (key === "services" ? !isDefaultServices(value as string[]) : text) params.set(key, text);
  }

  if (near) params.set("near", "1");
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function filterServers(servers: MapServer[], filters: DiscoverFilters) {
  const search = filters.search.trim().slice(0, 100).toLowerCase();
  const hostCounts = new Map<string, number>();
  // Multi-server host is a speedtest idea (several Ookla servers on one machine), so iperf3 points don't count toward it.
  if (filters.capabilities.includes("multiHost"))
    for (const server of servers) {
      if (server.service !== "speedtest") continue;
      const name = hostname(server.host);
      if (name) hostCounts.set(name, (hostCounts.get(name) ?? 0) + 1);
    }
  const capability: Record<string, (server: MapServer) => boolean> = {
    port8080: (server) => !!server.host?.endsWith(":8080") && (server.ipv4 === true || server.ipv6 === true),
    ipv6Endpoint: (server) => server.ipv6Address !== null,
    tls: (server) => server.tls === true,
    multiHost: (server) => server.service === "speedtest" && (hostCounts.get(hostname(server.host) ?? "") ?? 0) > 1,
  };

  return servers.filter(
    (server) =>
      (!search ||
        [server.city, server.country, server.sponsor, server.host ?? "", server.ipv4Address ?? "", server.ipv6Address ?? "", server.asnName ?? ""].some((value) =>
          value.toLowerCase().includes(search),
        ) ||
        String(server.id) === search ||
        (server.asn !== null && search.replace(/^as\s?/, "") === String(server.asn))) &&
      filters.services.includes(server.service) &&
      (!filters.health.length || filters.health.includes(server.health ?? "unknown")) &&
      filters.ipType.every((type) => server[type as "ipv4" | "ipv6"] === true) &&
      filters.capabilities.every((key) => capability[key](server)) &&
      (!filters.country || server.country === filters.country),
  );
}

// Nearest first by city coordinates; servers without a location go last with km null.
export function sortByDistance(servers: MapServer[], origin: { lat: number; lng: number }) {
  return servers
    .map((server) => ({ ...server, km: server.latitude === null || server.longitude === null ? null : haversineKm(origin, { lat: server.latitude, lng: server.longitude }) }))
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
}

export const healthText = { online: "text-green-500", degraded: "text-yellow-500", offline: "text-red-500" };
export const healthLabel = { online: "Healthy", degraded: "Degraded", offline: "Unreachable" };

// The ring shows the rarest service at a place: nearly every iperf3 host shares its coordinates with a speedtest server.
const serviceRank: Record<Service, number> = { speedtest: 0, iperf3: 1, probe: 2 };
const severity = { online: 1, degraded: 2, offline: 3 } as const;

// One point per city location; a city's color is its worst checked server, or "partial" when some but not all checked servers are offline.
export function toCityFeatures(servers: MapServer[]) {
  const cities = new Map<string, { city: string; country: string; count: number; health: string; service: Service; lng: number; lat: number; checked: number; offline: number }>();
  for (const server of servers) {
    if (server.latitude === null || server.longitude === null) continue;
    const key = locationKey(server);
    const city = cities.get(key) ?? {
      city: server.city,
      country: server.country,
      count: 0,
      health: "unknown",
      service: server.service,
      lng: server.longitude,
      lat: server.latitude,
      checked: 0,
      offline: 0,
    };

    city.count++;
    if (serviceRank[server.service] > serviceRank[city.service]) city.service = server.service;
    if (server.health) city.checked++;
    if (server.health === "offline") city.offline++;
    if (server.health && (city.health === "unknown" || severity[server.health] > severity[city.health as keyof typeof severity])) city.health = server.health;
    cities.set(key, city);
  }

  return {
    type: "FeatureCollection" as const,
    features: [...cities.entries()].map(([key, { lng, lat, checked, offline, ...properties }]) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [lng, lat] },
      properties: { key, ...properties, health: offline && offline < checked ? "partial" : properties.health },
    })),
  };
}

export const serverKey = (server: Pick<MapServer, "service" | "id">) => `${server.service}-${server.id}`;
export const serverHref = (server: Pick<MapServer, "service" | "id">) =>
  server.service === "iperf3" ? iperf3Href(server.id) : server.service === "probe" ? probeHref(server.id) : speedtestHref(server.id);
// Probes have no city (Atlas only gives coordinates), so fall back to the country.
export const placeLabel = (server: Pick<MapServer, "city" | "country">) => (server.city ? `${server.city}, ${server.country}` : server.country);
// Map dot ring colors; fill is health, so these avoid the health palette.
export const serviceRing: Record<Service, string> = { speedtest: "#ffffff", iperf3: "#3b82f6", probe: "#d946ef" };
export const serviceLabel: Record<Service, string> = { speedtest: "Speedtest", iperf3: "iperf3", probe: "Atlas probe" };

export const locationKey = (server: Pick<MapServer, "latitude" | "longitude">) => `${server.latitude},${server.longitude}`;

export function boundsOf({ features }: ReturnType<typeof toCityFeatures>): [[number, number], [number, number]] | null {
  if (!features.length) return null;
  const lngs = features.map((feature) => feature.geometry.coordinates[0]);
  const lats = features.map((feature) => feature.geometry.coordinates[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}
