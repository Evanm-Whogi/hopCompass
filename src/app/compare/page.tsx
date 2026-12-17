export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import CompareRemove from "@/components/CompareRemove";
import CopyField from "@/components/CopyField";
import HealthIcon from "@/components/HealthIcon";
import WatchButton from "@/components/WatchButton";
import WatchlistRedirect from "@/components/WatchlistRedirect";
import { probeWorks } from "@/lib/atlas/parse";
import { getProbe, getProbeDailyHealth } from "@/lib/atlas/queries";
import { healthLabel, serverHref, serviceLabel, type Health } from "@/lib/discover";
import { requireEnv } from "@/lib/env";
import { getIperf3DailyHealth, getIperf3Server } from "@/lib/iperf3/queries";
import { asnHref, countryHref } from "@/lib/links";
import { getDailyHealth, getServer } from "@/lib/speedtest/queries";
import { parseKey, parseKeys, watchKey, type WatchItem } from "@/lib/watchlist";

export const metadata: Metadata = {
  title: "Watchlist & compare",
  description: "Compare speedtest servers, iperf3 servers and RIPE Atlas probes side by side: health, uptime and TCP connect latency.",
  // Built from each visitor's own watchlist (?ids=), so there is nothing stable to index.
  robots: { index: false, follow: true },
};

const yesNo = (value: boolean | null) => (value === null ? "Not checked" : value ? "Yes" : "No");
const ms = (value: number | null) => (value === null ? "—" : `${value} ms`);

type Checks = Awaited<ReturnType<typeof getDailyHealth>>;
// One column of the comparison, whatever the service. checks is null for probes: Atlas reports their status, this app doesn't check them.
type Item = WatchItem & {
  key: string;
  name: string;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  health: Health;
  uptime30d: number | null;
  checks: Checks | null;
  ipv4: boolean | null;
  ipv6: boolean | null;
  tls: boolean | null;
  asn: number | null;
  asnName: string | null;
  host: string | null;
  lastCheckedAt: Date | null;
};

async function loadItem(item: WatchItem): Promise<Item | null> {
  const key = watchKey(item);
  if (item.service === "speedtest") {
    const server = await getServer(item.id);

    return (
      server && {
        ...item,
        key,
        name: server.sponsor,
        city: server.city,
        country: server.country,
        countryCode: server.countryCode,
        health: server.health,
        uptime30d: server.uptime30d,
        checks: await getDailyHealth(item.id),
        ipv4: server.ipv4,
        ipv6: server.ipv6,
        tls: server.tls,
        asn: server.asn,
        asnName: server.asnName,
        host: server.host,
        lastCheckedAt: server.lastCheckedAt,
      }
    );
  }

  if (item.service === "iperf3") {
    const server = await getIperf3Server(item.id);
    // The monitor handshakes IPv4 when there is one, else IPv6, so only that family's reachability is known (as on Discover).
    const reachable = server?.health ? server.health !== "offline" : null;
    return server
      ? {
          ...item,
          key,
          name: server.provider ?? server.host,
          city: server.city,
          country: server.country,
          countryCode: server.countryCode,
          health: server.health,
          uptime30d: server.uptime30d,
          checks: await getIperf3DailyHealth(item.id),
          ipv4: server.ipv4Address ? reachable : null,
          ipv6: !server.ipv4Address && server.ipv6Address ? reachable : null,
          tls: null,
          asn: server.asn,
          asnName: server.asnName,
          host: `${server.host}:${server.portMin}`,
          lastCheckedAt: server.lastCheckedAt,
        }
      : null;
  }

  const probe = await getProbe(item.id);
  return probe
    ? {
        ...item,
        key,
        name: probe.description ?? `Atlas probe #${probe.id}`,
        city: null,
        country: probe.country,
        countryCode: probe.countryCode,
        health: probe.status === "gone" ? null : probe.health,
        uptime30d: (await getProbeDailyHealth(item.id)).uptime30d,
        checks: null,
        ipv4: probeWorks(probe.tags, 4),
        ipv6: probeWorks(probe.tags, 6),
        tls: null,
        asn: probe.asnV4 ?? probe.asnV6,
        asnName: null,
        host: null,
        lastCheckedAt: probe.lastSyncedAt,
      }
    : null;
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string | string[] }> }) {
  const { ids: raw } = await searchParams;
  const ids = parseKeys(typeof raw === "string" ? raw : "");
  const items = (await Promise.all(ids.map((key) => loadItem(parseKey(key))))).filter((item) => item !== null);
  const without = (key: string) => {
    const rest = items.map((item) => item.key).filter((other) => other !== key);
    return rest.length ? `/compare?ids=${rest.join(",")}` : "/compare";
  };

  const latency = (item: Item, label: string) => item.checks?.windows.find((row) => row.label === label);
  const windows = items.find((item) => item.checks)?.checks?.windows.map((row) => row.label) ?? [];

  // [label, value per server, number used to mark the best column (lower or higher wins)]
  type Row = [label: string, render: (item: Item) => ReactNode, score?: (item: Item) => number | null, direction?: "low" | "high"];
  const rows: Row[] = [
    ["Service", (item) => serviceLabel[item.service]],
    [
      "Health",
      (item) => (
        <span className="inline-flex items-center gap-1.5">
          <HealthIcon health={item.health} />
          {item.health ? healthLabel[item.health] : "Not checked"}
        </span>
      ),
    ],
    ["Uptime, 30 days", (item) => (item.uptime30d === null ? "—" : `${item.uptime30d.toFixed(1)}%`), (item) => item.uptime30d, "high"],
    ["Checks passed, 30 days", (item) => (item.checks ? `${item.checks.passed}/${item.checks.total}` : "—")],
    // Speedtest and iperf3 have the same latency windows (from summarizeChecks); probes have none.
    ...windows.flatMap((label): Row[] => [
      [`p50 latency, ${label}`, (item) => ms(latency(item, label)?.p50 ?? null), (item) => latency(item, label)?.p50 ?? null, "low"],
      [`p95 latency, ${label}`, (item) => ms(latency(item, label)?.p95 ?? null), (item) => latency(item, label)?.p95 ?? null, "low"],
    ]),
    ["Jitter, 30 days", (item) => ms(item.checks?.jitter ?? null), (item) => item.checks?.jitter ?? null, "low"],
    ["IPv4 reachable", (item) => (item.service === "probe" ? (item.ipv4 ? "Works (Atlas check)" : "Not working") : yesNo(item.ipv4))],
    ["IPv6 reachable", (item) => (item.service === "probe" ? (item.ipv6 ? "Works (Atlas check)" : "Not working") : yesNo(item.ipv6))],
    ["TLS on port", (item) => (item.service === "speedtest" ? yesNo(item.tls) : "—")],
    [
      "Network",
      (item) =>
        item.asn ? (
          <Link href={asnHref(item.asn)} className="hover:underline">
            AS{item.asn}
            {item.asnName && <span className="block text-xs text-muted">{item.asnName}</span>}
          </Link>
        ) : (
          "—"
        ),
    ],
    ["Host", (item) => <code className="break-all text-xs">{item.host ?? "—"}</code>],
    ["Last checked", (item) => (item.lastCheckedAt ? item.lastCheckedAt.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "Never")],
  ];
  const best = (score: Row[2], direction: Row[3]) => {
    const values = items.map((item) => score?.(item) ?? null).filter((value) => value !== null);
    if (!score || values.length < 2 || new Set(values).size < 2) return null;
    return direction === "low" ? Math.min(...values) : Math.max(...values);
  };

  return (
    <div className="container mx-auto space-y-6 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Watchlist</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Compare servers</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Latency is TCP connect time from this app, not a speed test. Probe uptime is connected time as reported by RIPE Atlas. The best value in each row is highlighted.
        </p>
      </header>
      {!ids.length ? (
        <WatchlistRedirect />
      ) : !items.length ? (
        <p className="text-muted">
          None of these servers exist any more.{" "}
          <Link href="/compare" className="text-accent hover:underline">
            Open your watchlist
          </Link>
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-borders bg-foreground">
            <table className="w-full min-w-150 text-left text-sm">
              <thead>
                <tr className="align-top">
                  <th scope="col" className="w-48 px-4 py-4 text-xs font-medium uppercase tracking-wider text-muted">
                    Server
                  </th>
                  {items.map((item) => (
                    <th key={item.key} scope="col" className="min-w-48 px-4 py-4 font-normal">
                      <Link href={serverHref(item)} className="font-semibold hover:underline">
                        {item.name}
                      </Link>
                      <p className="text-xs text-muted">
                        #{item.id}
                        {item.city && ` · ${item.city}`}
                        {item.country && (
                          <>
                            {item.city ? ", " : " · "}
                            {item.countryCode ? (
                              <Link href={countryHref(item.countryCode)} className="hover:underline">
                                {item.country}
                              </Link>
                            ) : (
                              item.country
                            )}
                          </>
                        )}
                      </p>
                      <div className="mt-2 flex items-center gap-2">
                        <WatchButton service={item.service} id={item.id} />
                        <CompareRemove watchKey={item.key} href={without(item.key)} />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borders border-t border-borders">
                {rows.map(([label, render, score, direction]) => {
                  const top = best(score, direction);

                  return (
                    <tr key={label}>
                      <th scope="row" className="px-4 py-3 font-normal text-muted">
                        {label}
                      </th>
                      {items.map((item) => {
                        const winner = top !== null && score?.(item) === top;

                        return (
                          <td key={item.key} className={`px-4 py-3 tabular-nums ${winner ? "font-semibold text-accent" : ""}`}>
                            {render(item)}
                            {winner && <span className="sr-only"> (best)</span>}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {ids.length > items.length && (
            <p className="text-xs text-muted">
              {ids.length - items.length} server{ids.length - items.length === 1 ? " is" : "s are"} no longer listed and {ids.length - items.length === 1 ? "was" : "were"} skipped.
            </p>
          )}
          <div className="max-w-2xl">
            <p className="mb-1 text-xs text-muted">Share this comparison</p>
            <div className="rounded border border-borders">
              <CopyField value={`${requireEnv("SITE_URL")}/compare?ids=${items.map((item) => item.key).join(",")}`} label="Comparison link" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
