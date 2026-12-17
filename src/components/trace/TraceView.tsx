"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import TraceMap, { type TracePath } from "@/components/trace/TraceMap";
import type { MapStyles } from "@/components/DiscoverMap";
import type { TraceView as View } from "@/lib/atlas/measure";
import { hopStats, tracePath, type HopStats } from "@/lib/atlas/trace";
import { asnHref, probeHref } from "@/lib/links";
import { formatTime } from "@/lib/format";

const COLORS = ["#8b5cf6", "#06b6d4", "#f59e0b", "#ec4899", "#10b981"];
const ms = (value: number | null) => (value === null ? "—" : value.toFixed(1));
const cell = "px-4 py-2.5 whitespace-nowrap";

function HopAsn({ view, ip }: { view: View; ip: string | undefined }) {
  const info = ip ? view.hops[ip] : undefined;
  return info?.asn ? (
    <Link href={asnHref(info.asn)} title={info.asName ?? undefined} className="hover:underline">
      AS{info.asn}
    </Link>
  ) : (
    <span className="text-muted">—</span>
  );
}

// The hops after the last one that answered: a target or firewall dropping the probes. Shown as one row, like mtr's "???".
function splitSilent(stats: HopStats[]) {
  let last = stats.length - 1;
  while (last >= 0 && stats[last].received === 0) last--;
  return { answered: stats.slice(0, last + 1), silent: stats.slice(last + 1) };
}

function SilentRow({ silent, columns }: { silent: HopStats[]; columns: number }) {
  if (!silent.length) return null;
  const range = silent.length === 1 ? `${silent[0].hop}` : `${silent[0].hop}–${silent.at(-1)!.hop}`;

  return (
    <tr>
      <td className={cell}>{range}</td>
      <td colSpan={columns - 1} className="px-4 py-2.5 text-muted">
        * No reply: the target, or a firewall before it, drops traceroute packets.
      </td>
    </tr>
  );
}

function HopHost({ view, ips, placed }: { view: View; ips: string[]; placed: Set<string> }) {
  if (!ips.length) return <span className="text-muted">*</span>;

  return (
    <span className="flex flex-col">
      {ips.map((ip) => (
        <span key={ip}>
          <span className="font-mono">{ip}</span>
          {placed.has(ip) && view.hops[ip]?.place?.city && <span className="text-muted"> · {view.hops[ip]!.place!.city}</span>}
        </span>
      ))}
    </span>
  );
}

function MtrTable({ view, stats, placed }: { view: View; stats: HopStats[]; placed: Set<string> }) {
  const { answered, silent } = splitSilent(stats);

  return (
    <table className="w-full min-w-180 text-left text-sm tabular-nums">
      <thead className="border-b border-borders text-xs uppercase tracking-wider text-muted">
        <tr>
          {["Hop", "Host", "ASN", "Loss %", "Sent", "Avg", "Best", "Worst", "StDev"].map((label) => (
            <th key={label} scope="col" className={`${cell} font-medium`}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-borders/70">
        {answered.map((hop) => (
          <tr key={hop.hop}>
            <td className={cell}>{hop.hop}</td>
            <td className="px-4 py-2.5">
              <HopHost view={view} ips={hop.ips} placed={placed} />
            </td>
            <td className={cell}>
              <HopAsn view={view} ip={hop.ips[0]} />
            </td>
            <td className={`${cell} ${hop.loss === 100 ? "text-muted" : hop.loss > 0 ? "text-red-500" : ""}`}>{hop.loss}%</td>
            <td className={cell}>{hop.sent}</td>
            <td className={cell}>{ms(hop.avg)}</td>
            <td className={cell}>{ms(hop.best)}</td>
            <td className={cell}>{ms(hop.worst)}</td>
            <td className={cell}>{ms(hop.stdev)}</td>
          </tr>
        ))}
        <SilentRow silent={silent} columns={9} />
      </tbody>
    </table>
  );
}

function TracerouteTable({ view, stats, placed }: { view: View; stats: HopStats[]; placed: Set<string> }) {
  const { answered, silent } = splitSilent(stats);

  return (
    <table className="w-full min-w-150 text-left text-sm tabular-nums">
      <thead className="border-b border-borders text-xs uppercase tracking-wider text-muted">
        <tr>
          {["Hop", "Address", "ASN", "RTT 1", "RTT 2", "RTT 3"].map((label) => (
            <th key={label} scope="col" className={`${cell} font-medium`}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-borders/70">
        {answered.map((hop) => (
          <tr key={hop.hop}>
            <td className={cell}>{hop.hop}</td>
            <td className="px-4 py-2.5">
              <HopHost view={view} ips={hop.ips} placed={placed} />
            </td>
            <td className={cell}>
              <HopAsn view={view} ip={hop.ips[0]} />
            </td>
            {[0, 1, 2].map((index) => (
              <td key={index} className={cell}>
                {index < hop.rtts.length ? (hop.rtts[index] === null ? "*" : `${hop.rtts[index]!.toFixed(2)} ms`) : ""}
              </td>
            ))}
          </tr>
        ))}
        <SilentRow silent={silent} columns={6} />
      </tbody>
    </table>
  );
}

export default function TraceView({ initial, styles }: { initial: View; styles: MapStyles }) {
  const [view, setView] = useState(initial);
  const [chosen, setChosen] = useState<number | null>(null);
  const [tab, setTab] = useState<"mtr" | "traceroute">("mtr");
  const [copied, setCopied] = useState(false);

  // Poll until the run is complete; the server shares one Atlas poll between all viewers.
  useEffect(() => {
    if (view.completed) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        fetch(`/api/trace/${view.id}`, { signal: controller.signal, cache: "no-store" })
          .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
          .then(setView, () => {
            if (!controller.signal.aborted) setView((current) => ({ ...current }));
          }),
      2000,
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view]);

  const probes = useMemo(
    () =>
      view.results.map((trace, index) => {
        const stats = hopStats(trace);
        const probe = view.probes[trace.probeId];
        const source = probe?.latitude != null && probe.longitude != null ? { lat: probe.latitude, lng: probe.longitude } : null;
        const places = Object.fromEntries(Object.entries(view.hops).map(([ip, info]) => [ip, info.place]));
        const final = [...stats].reverse().find((hop) => hop.received > 0);
        const path = tracePath(stats, source, places);
        // Cities are shown only where the RTT check accepted IPmap's place (the same rule as the map).
        return { trace, stats, probe, color: COLORS[index % COLORS.length], final, path, placed: new Set(path.flatMap((point) => point.ips)) };
      }),
    [view],
  );

  const selected = chosen ?? probes[0]?.trace.probeId ?? null;
  const current = probes.find((probe) => probe.trace.probeId === selected);
  // A chosen probe is shown alone on the map; none chosen shows every probe.
  const paths: TracePath[] = useMemo(
    () => probes.filter((probe) => chosen === null || probe.trace.probeId === chosen).map((probe) => ({ probeId: probe.trace.probeId, color: probe.color, points: probe.path })),
    [probes, chosen],
  );

  const toggle = (probeId: number) => setChosen((current) => (current === probeId ? null : probeId));

  const expected = view.probesScheduled || view.requested;
  const failed = view.completed && view.results.length === 0;
  const unreached = view.results.length > 0 && view.results.every((trace) => !trace.reached);
  const status = !view.completed
    ? `Running: ${view.results.length} of ${expected} probes reported`
    : failed
      ? `No results${view.status ? ` (${view.status})` : ""}`
      : `Complete: ${view.results.length} ${view.results.length === 1 ? "probe" : "probes"}${unreached ? ", target didn't answer" : ""}`;
  const copy = () =>
    navigator.clipboard.writeText(location.href).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  const button = "rounded-lg border border-borders px-3 py-1.5 text-sm hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <div className="container mx-auto space-y-6">
      <header className="rounded-xl border border-borders bg-foreground p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Traceroute · MTR</p>
            <h1 className="mt-2 break-all text-3xl font-semibold tracking-tight md:text-4xl">{view.target}</h1>
            <p className="mt-2 text-muted">
              <span className="font-mono">{view.targetIp}</span> · IPv{view.af} · {view.protocol}
              {view.port !== null && ` port ${view.port}`} · from {view.from.label} · started {formatTime(new Date(view.requestedAt))}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={button}>
              {copied ? "Copied" : "Copy link"}
            </button>
            <a href={`https://atlas.ripe.net/measurements/${view.id}/`} target="_blank" rel="noopener noreferrer" className={button}>
              View on RIPE Atlas
            </a>
            <Link href={`/trace?target=${encodeURIComponent(view.target)}`} className={button}>
              New trace
            </Link>
          </div>
        </div>
        <p role="status" className="mt-4 inline-flex items-center gap-2 rounded-full border border-borders px-3 py-1 text-sm">
          {!view.completed && <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden />}
          {status}
        </p>
      </header>

      <section aria-label="Map of the paths" className="overflow-hidden rounded-xl border border-borders bg-foreground">
        <div className="h-[480px]">
          <TraceMap paths={paths} selected={selected} styles={styles} onSelect={toggle} />
        </div>
        <p className="border-t border-borders px-5 py-3 text-xs text-muted">
          Each probe&apos;s path appears when that probe reports (Atlas sends a whole traceroute at once). The moving dot replays it, timed by the measured round-trip times. Click a probe below to
          show only its path; click it again to show all. Hop locations come from RIPE IPmap and are approximate; hops it can&apos;t place, or whose place the measured time rules out (such as anycast
          addresses), are left off the map.
        </p>
      </section>

      <section aria-label="Probes" className="overflow-hidden rounded-xl border border-borders bg-foreground">
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm tabular-nums">
            <thead className="border-b border-borders bg-background/50 text-xs uppercase tracking-wider text-muted">
              <tr>
                {["Probe", "Location", "Network", "Hops", "Final RTT", "Final loss", "Reached"].map((label) => (
                  <th key={label} scope="col" className="px-5 py-3 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-borders/70">
              {probes.map(({ trace, probe, color, final, stats }) => (
                <tr key={trace.probeId} onClick={() => toggle(trace.probeId)} className={`cursor-pointer ${trace.probeId === selected ? "bg-accent/10" : "hover:bg-background/50"}`}>
                  <td className="whitespace-nowrap px-5 py-3">
                    {/* The click bubbles to the row, which toggles this probe alone on the map. */}
                    <button
                      type="button"
                      className="inline-flex items-center gap-2 font-medium hover:underline"
                      aria-pressed={trace.probeId === chosen}
                      title={trace.probeId === chosen ? "Show all probes" : "Show only this probe"}
                    >
                      <span className="size-3 rounded-full" style={{ background: color }} aria-hidden />#{trace.probeId}
                    </button>
                    <Link href={probeHref(trace.probeId)} onClick={(event) => event.stopPropagation()} className="ml-2 text-xs text-muted hover:underline">
                      details
                    </Link>
                  </td>
                  <td className="max-w-64 truncate px-5 py-3">
                    {probe?.description ? `${probe.description}, ` : ""}
                    {probe?.country ?? "Unknown"}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3">
                    {probe?.asn ? (
                      <Link href={asnHref(probe.asn)} className="hover:underline">
                        AS{probe.asn}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-3">{stats.length}</td>
                  <td className="whitespace-nowrap px-5 py-3">{final?.avg != null ? `${final.avg.toFixed(1)} ms` : "—"}</td>
                  <td className={`px-5 py-3 ${final && final.loss > 0 ? "text-red-500" : ""}`}>{final ? `${final.loss}%` : "—"}</td>
                  <td className="px-5 py-3">{trace.reached ? "Yes" : <span className="text-red-500">No</span>}</td>
                </tr>
              ))}
              {!view.completed && view.results.length < expected && (
                <tr>
                  <td colSpan={7} className="px-5 py-4 text-muted">
                    <span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-accent" aria-hidden />
                    Waiting for {expected - view.results.length} more {expected - view.results.length === 1 ? "probe" : "probes"}… usually under a minute.
                  </td>
                </tr>
              )}
              {view.completed && unreached && (
                <tr>
                  <td colSpan={7} className="px-5 py-4 text-muted">
                    {view.target} didn&apos;t answer any probe. That usually means the host or a firewall in front of it drops {view.protocol} traceroute packets, not that it is down; each path ends
                    at the last router that replied.
                    {view.protocol !== "TCP" && (
                      <>
                        {" "}
                        <Link
                          href={`/trace?${new URLSearchParams({ target: view.target, af: String(view.af), type: view.from.type, value: view.from.value, protocol: "TCP", port: "443" })}`}
                          className="text-accent hover:underline"
                        >
                          Try TCP port 443 instead
                        </Link>
                        ; many hosts that drop ICMP still answer there.
                      </>
                    )}
                  </td>
                </tr>
              )}
              {failed && (
                <tr>
                  <td colSpan={7} className="px-5 py-4 text-muted">
                    No probe reported back. Try another source, or fewer probes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {current && (
        <section aria-label={`Hops from probe ${current.trace.probeId}`} className="overflow-hidden rounded-xl border border-borders bg-foreground">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borders px-5 py-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <span className="size-3 rounded-full" style={{ background: current.color }} aria-hidden />
              Probe #{current.trace.probeId} → {view.target}
            </h2>
            <div role="tablist" aria-label="View" className="flex rounded-lg border border-borders p-0.5 text-sm">
              {(["mtr", "traceroute"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={tab === name}
                  onClick={() => setTab(name)}
                  className={`rounded-md px-3 py-1 ${tab === name ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
                >
                  {name === "mtr" ? "MTR" : "Traceroute"}
                </button>
              ))}
            </div>
          </div>
          <div role="tabpanel" className="overflow-x-auto">
            {tab === "mtr" ? <MtrTable view={view} stats={current.stats} placed={current.placed} /> : <TracerouteTable view={view} stats={current.stats} placed={current.placed} />}
          </div>
          <p className="border-t border-borders px-5 py-3 text-xs text-muted">
            MTR-style view from a 3-packet {view.protocol} traceroute, times in ms. Loss at a middle hop that doesn&apos;t continue to later hops is usually the router limiting its own replies, not
            real packet loss.
          </p>
        </section>
      )}
    </div>
  );
}
