import type { Iperf3State } from "@/lib/probe";
import { regionNames } from "@/lib/format";

type ListedIperf3 = {
  host: string;
  portMin: number;
  portMax: number;
  options: string | null;
  capacity: string | null;
  provider: string | null;
  countryCode: string | null;
  country: string | null;
  city: string | null;
};

const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

// The iperf3serverlist.net JSON export: [{ "IP/HOST", "PORT" ("5201" or "5201-5210"), "OPTIONS" ("-R,-6"), "GB/S", "COUNTRY", "SITE", "PROVIDER" }].
// Bad rows are skipped, so one typo in a community list doesn't block the import; a feed with no usable rows throws.
export function parseIperf3List(data: unknown) {
  if (!Array.isArray(data)) throw new Error("iperf3 list is not an array");
  const rows = new Map<string, ListedIperf3>();
  let skipped = 0;
  for (const item of data) {
    const row = item as Record<string, unknown> | null;
    const host = text(row?.["IP/HOST"], 253)?.toLowerCase();
    const ports = typeof row?.PORT === "string" ? /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(row.PORT.trim()) : null;
    const portMin = Number(ports?.[1]),
      portMax = Number(ports?.[2] ?? ports?.[1]);
    // Port ranges are one daemon per port; more than 100 is not a real listing.
    if (!host || !/^[a-z0-9.-]+$/.test(host) || !ports || portMin < 1 || portMax > 65535 || portMax < portMin || portMax - portMin > 100) {
      skipped++;
      continue;
    }

    const code = text(row?.COUNTRY, 2)?.toUpperCase();
    const countryCode = code && /^[A-Z]{2}$/.test(code) ? code : null;
    const flags =
      typeof row?.OPTIONS === "string"
        ? row.OPTIONS.split(",")
            .map((flag) => flag.trim())
            .filter((flag) => /^-[A-Za-z0-9]{1,3}$/.test(flag))
        : [];
    rows.set(`${host}:${portMin}`, {
      host,
      portMin,
      portMax,
      options: flags.length ? flags.join(",") : null,
      capacity: text(row?.["GB/S"], 20),
      provider: text(row?.PROVIDER, 200),
      countryCode,
      country: countryCode ? (regionNames.of(countryCode) ?? null) : null,
      city: text(row?.SITE, 100),
    });
  }

  if (!rows.size) throw new Error("iperf3 list has no usable rows");
  return { rows: [...rows.values()], skipped };
}

// Ports tried on each check, in order, stopping at the first ready daemon. Capped so a check costs at most 3 connections.
export function portsToCheck(portMin: number, portMax: number) {
  return Array.from({ length: Math.min(3, portMax - portMin + 1) }, (_, index) => portMin + index);
}

const rank: Record<Iperf3State, number> = { ready: 3, busy: 2, closed: 1, unreachable: 0 };
// The best result across the ports tried: one ready daemon makes the server ready.
export function bestResult<T extends { state: Iperf3State }>(results: T[]) {
  return results.reduce((best, result) => (rank[result.state] > rank[best.state] ? result : best));
}

// busy still means the daemon works (it is running someone's test); closed means something answers TCP but not iperf3.
export function iperf3Health(state: Iperf3State) {
  return state === "ready" || state === "busy" ? "online" : state === "closed" ? "degraded" : "offline";
}

export const isIperf3Success = (state: Iperf3State) => state === "ready" || state === "busy";

export function iperf3Note(state: Iperf3State, port: number) {
  return state === "ready"
    ? `iperf3 answered ready on port ${port}`
    : state === "busy"
      ? `iperf3 answered busy on port ${port} (running another test)`
      : state === "closed"
        ? `TCP opened on port ${port} but iperf3 did not answer`
        : `No TCP connection on port ${port} from this app`;
}

export const portLabel = ({ portMin, portMax }: { portMin: number; portMax: number }) => (portMin === portMax ? String(portMin) : `${portMin}–${portMax}`);
