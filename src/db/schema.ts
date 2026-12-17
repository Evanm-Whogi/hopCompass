import { boolean, doublePrecision, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const healthStates = ["online", "degraded", "offline"] as const;

export const speedtestServers = pgTable("speedtest_servers", {
  id: integer("id").primaryKey(),
  city: text("city").notNull(),
  countryCode: text("country_code").notNull(),
  country: text("country").notNull(),
  sponsor: text("sponsor").notNull(),
  sourcePath: text("source_path").notNull(),
  host: text("host"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  ipv4: boolean("ipv4"),
  ipv6: boolean("ipv6"),
  // TLS handshake with a valid certificate on the server's port; null until checked.
  tls: boolean("tls"),
  // Ookla server version from the HELLO banner; kept when a check cannot read it.
  version: text("version"),
  // Expiry of the certificate served on the server port; null when it serves no TLS.
  certExpiresAt: timestamp("cert_expires_at", { withTimezone: true }),
  // Last public addresses DNS returned for the host; kept when a lookup fails.
  ipv4Address: text("ipv4_address"),
  ipv6Address: text("ipv6_address"),
  // Origin ASN of ipv4Address, refreshed when the address changes; null until looked up.
  asn: integer("asn"),
  asnName: text("asn_name"),
  health: text("health", { enum: ["online", "degraded", "offline"] }),
  uptime30d: doublePrecision("uptime_30d"),
  reviewed: boolean("reviewed").notNull().default(false),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastImportedAt: timestamp("last_imported_at", { withTimezone: true }).notNull().defaultNow(),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
});

export const speedtestEvents = pgTable(
  "speedtest_events",
  {
    id: serial("id").primaryKey(),
    serverId: integer("server_id")
      .notNull()
      .references(() => speedtestServers.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    health: text("health", { enum: ["online", "degraded", "offline"] }),
    note: text("note").notNull(),
  },
  (table) => [index("speedtest_events_server_time_idx").on(table.serverId, table.occurredAt), index("speedtest_events_time_idx").on(table.occurredAt)],
);

export const speedtestChecks = pgTable(
  "speedtest_checks",
  {
    id: serial("id").primaryKey(),
    serverId: integer("server_id")
      .notNull()
      .references(() => speedtestServers.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    success: boolean("success").notNull(),
    latencyMs: integer("latency_ms"),
  },
  (table) => [index("speedtest_checks_server_time_idx").on(table.serverId, table.occurredAt), index("speedtest_checks_time_idx").on(table.occurredAt)],
);

// Homepage searches that matched at least one server, shown as community pills.
export const recentSearches = pgTable(
  "recent_searches",
  { query: text("query").primaryKey(), lastSearchedAt: timestamp("last_searched_at", { withTimezone: true }).notNull(), searchCount: integer("search_count").notNull().default(1) },
  (table) => [index("recent_searches_time_idx").on(table.lastSearchedAt)],
);

// Existing page-view writes use this table; keep it independent of feed imports.
export const speedtestPageViews = pgTable("speedtest_page_views", {
  serverId: integer("server_id").primaryKey(),
  lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).notNull(),
  viewCount: integer("view_count").notNull().default(0),
});

// Persistent cache for third-party lookups (RIPEstat, Team Cymru DNS, PTR, endpoint probes); see src/lib/lookupCache.ts.
// fetchedAt is only bumped by a real outbound request, so it also counts requests for the daily RIPEstat budget.
export const lookupCache = pgTable(
  "lookup_cache",
  { key: text("key").primaryKey(), value: jsonb("value"), fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull() },
  (table) => [index("lookup_cache_fetched_idx").on(table.fetchedAt)],
);

// iperf3 servers are their own entity: imported from a public list or found by scanning speedtest hosts on port 5201,
// with no link back to the speedtest server they were found on. One row per host and port range (one daemon per port).
export const iperf3Servers = pgTable(
  "iperf3_servers",
  {
    id: serial("id").primaryKey(),
    host: text("host").notNull(),
    portMin: integer("port_min").notNull().default(5201),
    portMax: integer("port_max").notNull().default(5201),
    source: text("source", { enum: ["list", "speedtest_scan"] }).notNull(),
    // Client flags the operator allows, as listed (e.g. "-R,-6,-u"); null when unknown.
    options: text("options"),
    // Advertised link capacity in Gbit/s as listed (e.g. "10", "2x25"); null when unknown.
    capacity: text("capacity"),
    provider: text("provider"),
    countryCode: text("country_code"),
    country: text("country"),
    city: text("city"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    ipv4Address: text("ipv4_address"),
    ipv6Address: text("ipv6_address"),
    asn: integer("asn"),
    asnName: text("asn_name"),
    health: text("health", { enum: healthStates }),
    uptime30d: doublePrecision("uptime_30d"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenInSourceAt: timestamp("last_seen_in_source_at", { withTimezone: true }).notNull().defaultNow(),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    // Set when a listed server drops off the list; retired servers are no longer checked.
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("iperf3_servers_host_port_idx").on(table.host, table.portMin)],
);

// ready/busy = the daemon answered the handshake (busy = running another test); closed = TCP opened but no iperf3 answer;
// unreachable = no TCP connection. port is the one that gave the result.
export const iperf3Checks = pgTable(
  "iperf3_checks",
  {
    id: serial("id").primaryKey(),
    serverId: integer("server_id")
      .notNull()
      .references(() => iperf3Servers.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    state: text("state", { enum: ["ready", "busy", "closed", "unreachable"] }).notNull(),
    port: integer("port").notNull(),
    latencyMs: integer("latency_ms"),
  },
  (table) => [index("iperf3_checks_server_time_idx").on(table.serverId, table.occurredAt)],
);

export const iperf3Events = pgTable(
  "iperf3_events",
  {
    id: serial("id").primaryKey(),
    serverId: integer("server_id")
      .notNull()
      .references(() => iperf3Servers.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    health: text("health", { enum: healthStates }),
    note: text("note").notNull(),
  },
  (table) => [index("iperf3_events_server_time_idx").on(table.serverId, table.occurredAt), index("iperf3_events_time_idx").on(table.occurredAt)],
);

// RIPE Atlas probes, synced hourly from the public probe list. Health is Atlas's own connected/disconnected status, so there is
// no checks table: the events ledger holds every status change and the daily bars are built from those intervals.
// status "gone" = no longer connected or disconnected on Atlas (abandoned, written off or made private); gone probes are hidden.
// Probe IP addresses are deliberately not stored: many probes sit in homes, and prefix + ASN is all a directory needs.
export const atlasProbes = pgTable(
  "atlas_probes",
  {
    id: integer("id").primaryKey(),
    status: text("status", { enum: ["connected", "disconnected", "gone"] }).notNull(),
    statusSince: timestamp("status_since", { withTimezone: true }).notNull(),
    health: text("health", { enum: healthStates }),
    isAnchor: boolean("is_anchor").notNull().default(false),
    asnV4: integer("asn_v4"),
    asnV6: integer("asn_v6"),
    prefixV4: text("prefix_v4"),
    prefixV6: text("prefix_v6"),
    countryCode: text("country_code"),
    country: text("country"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    description: text("description"),
    // Atlas tag slugs, e.g. "home", "datacentre", "system-ipv6-works".
    tags: text("tags").array().notNull().default([]),
    firstConnectedAt: timestamp("first_connected_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("atlas_probes_status_idx").on(table.status), index("atlas_probes_country_idx").on(table.countryCode)],
);

export const atlasProbeEvents = pgTable(
  "atlas_probe_events",
  {
    id: serial("id").primaryKey(),
    probeId: integer("probe_id")
      .notNull()
      .references(() => atlasProbes.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    health: text("health", { enum: healthStates }),
    note: text("note").notNull(),
  },
  (table) => [index("atlas_probe_events_probe_time_idx").on(table.probeId, table.occurredAt), index("atlas_probe_events_time_idx").on(table.occurredAt)],
);

// Visitor-run one-off traceroutes. id is the Atlas measurement id (also the /trace/:id permalink).
// results hold each probe's parsed path (src/lib/atlas/trace.ts), without the probe's own addresses.
// requesterHash is a salted hash of the requester's IP, never the IP itself; credits is the budget reserved for the run.
export const atlasMeasurements = pgTable(
  "atlas_measurements",
  {
    id: integer("id").primaryKey(),
    target: text("target").notNull(),
    targetIp: text("target_ip").notNull(),
    af: integer("af").notNull(),
    sourceType: text("source_type", { enum: ["area", "country", "asn", "probe"] }).notNull(),
    sourceValue: text("source_value").notNull(),
    protocol: text("protocol", { enum: ["ICMP", "UDP", "TCP"] })
      .notNull()
      .default("ICMP"),
    port: integer("port"),
    requested: integer("requested").notNull(),
    credits: integer("credits").notNull(),
    requesterHash: text("requester_hash").notNull(),
    // Salted hash of the starter's random trace_visitor cookie: lists "your recent traces" per browser.
    visitorHash: text("visitor_hash"),
    status: text("status"),
    probesScheduled: integer("probes_scheduled"),
    results: jsonb("results").$type<import("@/lib/atlas/trace").ProbeTrace[]>().notNull().default([]),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("atlas_measurements_requested_idx").on(table.requestedAt), index("atlas_measurements_visitor_idx").on(table.visitorHash, table.requestedAt)],
);
