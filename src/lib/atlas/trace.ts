// Pure traceroute logic shared by the server and the browser: request validation, Atlas result parsing, MTR stats and map timing.
import { haversineKm } from "@/lib/insights";

// A one-off traceroute costs 30 credits per result (10 × 3 packets × 1 size step), doubled for one-offs.
export const CREDITS_PER_RESULT = 60;
export const MAX_PROBES = 5;
export const TRACES_PER_HOUR = 15;

// Atlas's own world areas for probe selection.
export const AREAS = [
  ["WW", "Worldwide"],
  ["West", "Americas"],
  ["North-Central", "Northern Europe"],
  ["South-Central", "Southern Europe and Africa"],
  ["North-East", "Northern Asia"],
  ["South-East", "Southern Asia and Oceania"],
] as const;
export type SourceType = "area" | "country" | "asn" | "probe";
// Many hosts drop ICMP but answer TCP (e.g. a web server on 443) or UDP, so the protocol is the visitor's choice.
export const PROTOCOLS = ["ICMP", "UDP", "TCP"] as const;
export type Protocol = (typeof PROTOCOLS)[number];

export type TraceRequest = { target: string; af: 4 | 6; from: { type: SourceType; value: string }; count: number; protocol: Protocol; port: number | null };

const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const ipv6 = /^[0-9a-f:]*:[0-9a-f:.]*$/i; // loose: the server re-checks every literal with isIP/isPublicIp
const hostname = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
export const literalFamily = (target: string) => (ipv4.test(target) ? (4 as const) : ipv6.test(target) ? (6 as const) : null);

// Validates a visitor's request; the target is a public hostname or IP literal (resolved and SSRF-checked on the server).
export function parseTraceRequest(body: unknown): { request: TraceRequest } | { error: string } {
  const input = body as Record<string, unknown> | null;
  const target =
    typeof input?.target === "string"
      ? input.target
          .trim()
          .toLowerCase()
          .replace(/^\[|\]$/g, "")
          .replace(/\.$/, "")
      : "";
  const family = literalFamily(target);
  if (!family && !hostname.test(target)) return { error: "Enter a hostname (example.com) or an IP address." };
  const af = family ?? (input?.af === 6 || input?.af === "6" ? 6 : 4);
  const from = input?.from as { type?: unknown; value?: unknown } | undefined;
  const type = from?.type,
    raw = typeof from?.value === "string" || typeof from?.value === "number" ? String(from.value).trim() : "";
  let value: string | null = null;
  if (type === "area") value = AREAS.find(([code]) => code === raw)?.[0] ?? null;
  else if (type === "country") value = /^[a-z]{2}$/i.test(raw) ? raw.toUpperCase() : null;
  else if (type === "asn" || type === "probe") {
    const number = Number(raw.replace(/^as/i, ""));
    value = Number.isSafeInteger(number) && number > 0 && number <= (type === "asn" ? 4294967295 : 2147483647) ? String(number) : null;
  }

  if (value === null) return { error: "Choose where to run the traceroute from." };
  const count = type === "probe" ? 1 : Number(input?.count ?? 3);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PROBES) return { error: `Use 1 to ${MAX_PROBES} probes.` };
  const protocol = PROTOCOLS.find((name) => name === String(input?.protocol ?? "ICMP").toUpperCase());
  if (!protocol) return { error: "Protocol must be ICMP, UDP or TCP." };
  const port = protocol === "TCP" ? Number(input?.port ?? 443) : null;
  if (port !== null && (!Number.isInteger(port) || port < 1 || port > 65535)) return { error: "Use a TCP port from 1 to 65535." };
  return { request: { target, af, from: { type: type as SourceType, value }, count, protocol, port } };
}

// Atlas "probes" spec for a request; only probes whose IPv4/IPv6 measurements work.
export const atlasProbeSpec = ({ af, from, count }: TraceRequest) => ({
  type: from.type === "probe" ? "probes" : from.type,
  value: from.type === "asn" ? Number(from.value) : from.value,
  requested: count,
  tags: { include: [`system-ipv${af}-works`] },
});

export function sourceLabel(from: { type: string; value: string }) {
  if (from.type === "area") return AREAS.find(([code]) => code === from.value)?.[1] ?? from.value;
  if (from.type === "asn") return `AS${from.value}`;
  if (from.type === "probe") return `probe #${from.value}`;
  return from.value; // country code; pages show the name
}

// One probe's answer. ip null + rtt null is a timeout ("*"); an ip with rtt null is an error/late reply.
type Reply = { ip: string | null; rtt: number | null };

export type ProbeTrace = { probeId: number; timestamp: number; reached: boolean; hops: { hop: number; replies: Reply[] }[] };

const ipText = (value: unknown) => (typeof value === "string" && /^[0-9a-f.:]{2,45}$/i.test(value) ? value : null);

// Atlas traceroute result → stored shape. Drops "from"/"src_addr" (the probe's own addresses), which are never stored.
export function parseTraceResult(raw: unknown): ProbeTrace | null {
  const result = raw as Record<string, unknown> | null;
  if (typeof result?.prb_id !== "number" || !Array.isArray(result.result)) return null;
  const hops = result.result.flatMap((entry: { hop?: unknown; result?: unknown }) => {
    if (typeof entry?.hop !== "number" || entry.hop < 1 || entry.hop > 255) return [];
    const replies = (Array.isArray(entry.result) ? entry.result : []).flatMap((reply: Record<string, unknown>): Reply[] =>
      reply?.dup ? [] : reply?.x === "*" ? [{ ip: null, rtt: null }] : [{ ip: ipText(reply?.from), rtt: typeof reply?.rtt === "number" && reply.rtt >= 0 && !reply.err ? reply.rtt : null }],
    );

    return [{ hop: entry.hop, replies }];
  });

  const last = hops.at(-1)?.replies.find((reply) => reply.ip);
  return {
    probeId: result.prb_id,
    timestamp: typeof result.timestamp === "number" ? result.timestamp : 0,
    hops,
    reached: result.destination_ip_responded === true || (!!last && last.ip === result.dst_addr),
  };
}

export type HopStats = {
  hop: number;
  ips: string[];
  sent: number;
  received: number;
  loss: number;
  best: number | null;
  avg: number | null;
  worst: number | null;
  stdev: number | null;
  rtts: (number | null)[];
};

const round = (value: number) => Math.round(value * 100) / 100;

// MTR-style row per hop from its (usually 3) packets.
export function hopStats(trace: ProbeTrace): HopStats[] {
  return trace.hops.map(({ hop, replies }) => {
    const rtts = replies.flatMap((reply) => (reply.rtt === null ? [] : [reply.rtt]));
    const avg = rtts.length ? rtts.reduce((sum, rtt) => sum + rtt, 0) / rtts.length : null;
    return {
      hop,
      ips: [...new Set(replies.flatMap((reply) => (reply.ip ? [reply.ip] : [])))],
      sent: replies.length,
      received: rtts.length,
      loss: replies.length ? Math.round((100 * (replies.length - rtts.length)) / replies.length) : 100,
      best: rtts.length ? round(Math.min(...rtts)) : null,
      worst: rtts.length ? round(Math.max(...rtts)) : null,
      avg: avg === null ? null : round(avg),
      stdev: avg === null ? null : round(Math.sqrt(rtts.reduce((sum, rtt) => sum + (rtt - avg) ** 2, 0) / rtts.length)),
      rtts: replies.map((reply) => reply.rtt),
    };
  });
}

// How long the animated packet spends on each leg: proportional to the RTT added by that leg (running max, so dips
// from ICMP deprioritisation don't go negative), with a floor so short legs stay visible. Sums to totalMs when possible.
export function segmentDurations(rtts: number[], totalMs = 4000, minMs = 150) {
  let max = 0;
  const weights = rtts.slice(1).map((rtt) => {
    const added = Math.max(0, rtt - max);
    max = Math.max(max, rtt);
    return added + 0.05;
  });

  const spare = Math.max(0, totalMs - minMs * weights.length),
    sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((weight) => minMs + (spare * weight) / sum);
}

// Points along the great circle from a to b ([lng, lat]); longitudes are unwrapped so lines never jump across the antimeridian.
export function greatCircle([lng1, lat1]: [number, number], [lng2, lat2]: [number, number], steps = 32): [number, number][] {
  const rad = Math.PI / 180;
  const toVector = (lng: number, lat: number) => [Math.cos(lat * rad) * Math.cos(lng * rad), Math.cos(lat * rad) * Math.sin(lng * rad), Math.sin(lat * rad)];
  const a = toVector(lng1, lat1),
    b = toVector(lng2, lat2);
  const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  if (angle < 1e-6)
    return [
      [lng1, lat1],
      [lng2, lat2],
    ];
  const points: [number, number][] = [];
  for (let step = 0; step <= steps; step++) {
    const t = step / steps,
      f = Math.sin((1 - t) * angle) / Math.sin(angle),
      g = Math.sin(t * angle) / Math.sin(angle);
    const [x, y, z] = [f * a[0] + g * b[0], f * a[1] + g * b[1], f * a[2] + g * b[2]];
    let lng = Math.atan2(y, x) / rad;
    const previous = points.at(-1)?.[0] ?? lng1; // seeded with lng1, so a leg starting at an unwrapped 238° stays there
    lng += 360 * Math.round((previous - lng) / 360);
    points.push([lng, Math.atan2(z, Math.hypot(x, y)) / rad]);
  }

  return points;
}

export type PathPoint = { lng: number; lat: number; rtt: number; loss: number; hops: number[]; ips: string[]; city: string | null };

// Light in fibre covers ~100 km per ms of round trip; the slack absorbs approximate probe and city coordinates.
const plausible = (km: number, rtt: number) => km <= rtt * 100 + 150;

// Map path for one probe: its location, then each hop IPmap could place, merging consecutive hops in the same city.
// IPmap often misplaces backbone routers (a Cogent hop in Minsk between New York and Kansas City), so places are filtered:
// 1. a place the hop's own RTT rules out (anycast, stale geo data) is dropped;
// 2. of the rest, the longest chain whose legs fit the RTT added between them is kept (see chainByRtt);
// 3. a hop far off the line between its neighbours is dropped (see dropDetours).
export function tracePath(stats: HopStats[], source: { lat: number; lng: number } | null, places: Record<string, { latitude: number; longitude: number; city: string | null } | null | undefined>) {
  // Lowest RTT at or after each hop: later hops are reached through it, so a slow ICMP reply doesn't count.
  const floors = new Map<number, number>();
  let floor = Infinity;
  for (const hop of [...stats].reverse()) {
    if (hop.avg !== null) floor = Math.min(floor, hop.avg);
    floors.set(hop.hop, floor);
  }

  const points: PathPoint[] = source ? [{ ...source, rtt: 0, loss: 0, hops: [], ips: [], city: null }] : [];
  for (const hop of stats) {
    if (hop.avg === null) continue;
    const ip = hop.ips.find((address) => places[address]);
    const place = ip ? places[ip]! : null;
    if (!ip || !place || (source && !plausible(haversineKm(source, { lat: place.latitude, lng: place.longitude }), hop.avg))) continue;
    push(points, { lng: place.longitude, lat: place.latitude, rtt: hop.avg, loss: hop.loss, hops: [hop.hop], ips: [ip], city: place.city });
  }

  const floorOf = (point: PathPoint) => (point.hops.length ? floors.get(point.hops[0])! : 0);
  const path = dropDetours(chainByRtt(points, floorOf, source ? 1 : 0), source ? 1 : 0);
  // Unwrap longitudes so crossing the antimeridian (Tokyo → San Jose) continues east past 180° instead of jumping back.
  for (let index = 1; index < path.length; index++) path[index].lng += 360 * Math.round((path[index - 1].lng - path[index].lng) / 360);
  return path;
}

// Shifts whole paths by multiples of 360° so they sit on the same copy of the world as the first one.
export function alignPaths<T extends { points: { lng: number }[] }>(paths: T[]): T[] {
  const mean = (path: T) => path.points.reduce((sum, point) => sum + point.lng, 0) / path.points.length;
  const reference = paths.find((path) => path.points.length);
  return paths.map((path) => {
    const turns = reference && path.points.length ? Math.round((mean(reference) - mean(path)) / 360) : 0;
    return turns ? { ...path, points: path.points.map((point) => ({ ...point, lng: point.lng + 360 * turns })) } : path;
  });
}

// Appends a point, merging it into the last one when both are in the same place.
function push(points: PathPoint[], point: PathPoint) {
  const last = points.at(-1);
  if (last && last.lat === point.lat && last.lng === point.lng) {
    Object.assign(last, { rtt: Math.max(last.rtt, point.rtt), loss: Math.max(last.loss, point.loss), hops: [...last.hops, ...point.hops], ips: [...last.ips, ...point.ips] });
  } else points.push({ ...point });
  return points;
}

// A leg can't be much longer than the RTT added across it allows. The slack is large because RTT floors are noisy and
// cities approximate; it still rules out jumping between continents with no added delay.
const legFits = (km: number, added: number) => km <= Math.max(0, added) * 100 + 2000;

// Longest chain of points (in hop order) whose every leg fits, ending at the last placed hop when it can: destination-side
// places are the most reliable, and one wrong early pick can't drag the rest of the path off course as a greedy pass would.
// Between chains of equal length the shorter route wins.
function chainByRtt(points: PathPoint[], floorOf: (point: PathPoint) => number, fixed: number) {
  if (points.length < 3) return points;
  const length = points.map(() => 0),
    previous = points.map(() => -1),
    km = points.map(() => 0);
  for (let j = 0; j < points.length; j++) {
    if (j < fixed || j === 0) {
      length[j] = 1;
      continue;
    }

    for (let i = 0; i < j; i++) {
      const leg = haversineKm(points[i], points[j]);
      if (!length[i] || !legFits(leg, floorOf(points[j]) - floorOf(points[i]))) continue;
      if (length[i] + 1 > length[j] || (length[i] + 1 === length[j] && km[i] + leg < km[j])) [length[j], previous[j], km[j]] = [length[i] + 1, i, km[i] + leg];
    }
  }

  let end = points.length - 1;
  if (!length[end]) end = length.indexOf(Math.max(...length));
  const kept: PathPoint[] = [];
  for (let index = end; index >= 0; index = previous[index]) kept.unshift(points[index]);
  return kept.reduce(push, []);
}

// A hop well off the line between its neighbours (Frankfurt → Kharkiv → Chicago) is dropped, worst first.
// shortcut: also hides real tromboning (Europe → US → Europe); use per-leg RTT if IPmap data gets better.
function dropDetours(points: PathPoint[], first: number) {
  for (;;) {
    let worst = -1,
      worstExcess = 0;
    for (let index = Math.max(1, first); index < points.length - 1; index++) {
      const [a, b, c] = [points[index - 1], points[index], points[index + 1]];
      const excess = haversineKm(a, b) + haversineKm(b, c) - (1.3 * haversineKm(a, c) + 500);
      if (excess > worstExcess) [worst, worstExcess] = [index, excess];
    }

    if (worst < 0) return points;
    points = [...points.slice(0, worst), ...points.slice(worst + 1)].reduce(push, []);
  }
}
