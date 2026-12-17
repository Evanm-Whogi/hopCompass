export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import TraceForm, { type TraceFormValues } from "@/components/trace/TraceForm";
import { creditsSpentToday, recentTraces, VISITOR_COOKIE } from "@/lib/atlas/measure";
import { getProbeSummary } from "@/lib/atlas/queries";
import { AREAS, CREDITS_PER_RESULT, MAX_PROBES, TRACES_PER_HOUR, PROTOCOLS, sourceLabel, type SourceType } from "@/lib/atlas/trace";
import { traceHref } from "@/lib/links";
import { formatNumber, formatTime, regionNames } from "@/lib/format";

export const metadata: Metadata = {
  title: "Online traceroute & MTR from worldwide probes",
  description:
    "Free online traceroute and MTR to any host or IP from RIPE Atlas probes around the world: hop-by-hop latency, packet loss and the network route drawn on a map. ICMP, UDP or TCP, IPv4 or IPv6.",
  alternates: { canonical: "/trace" },
};

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value.slice(0, 253) : "");

export default async function TracePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const [{ countries }, budget, recent] = await Promise.all([getProbeSummary(), creditsSpentToday(), recentTraces((await cookies()).get(VISITOR_COOKIE)?.value)]);

  // Prefill from links elsewhere on the site: ?target=host, ?type=probe&value=123, ?type=country&value=DE.
  const type = (["area", "country", "asn", "probe"] as const).find((name) => name === one(params.type)) ?? "area";
  const initial: TraceFormValues = {
    target: one(params.target),
    af: one(params.af) === "6" ? 6 : 4,
    type,
    count: type === "probe" ? 1 : 3,
    protocol: PROTOCOLS.find((name) => name === one(params.protocol).toUpperCase()) ?? "ICMP",
    port: /^\d{1,5}$/.test(one(params.port)) ? one(params.port) : "443",
    value: one(params.value) || (type === "area" ? AREAS[0][0] : type === "country" ? (countries[0]?.code ?? "") : ""),
  };

  const resultsLeft = Math.max(0, Math.floor((budget.cap - budget.spent) / CREDITS_PER_RESULT));
  const sourceName = (sourceType: SourceType, value: string) => (sourceType === "country" ? (regionNames.of(value) ?? value) : sourceLabel({ type: sourceType, value }));

  return (
    <div className="container mx-auto space-y-6 py-8">
      <header className="rounded-xl border border-borders bg-foreground p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">RIPE Atlas</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">Traceroute &amp; MTR</h1>
        <p className="mt-2 max-w-3xl text-muted">
          Trace the route to any public host from up to {MAX_PROBES}{" "}
          <Link href="/probes" className="text-accent hover:underline">
            RIPE Atlas probes
          </Link>{" "}
          around the world. Each probe sends 3 packets per hop (ICMP, UDP or TCP); you get a classic traceroute, an MTR-style hop table, and the path on a map.
        </p>
        <div className="mt-6">
          <TraceForm countries={countries} initial={initial} />
        </div>
        <p className="mt-4 text-xs text-muted">
          Limits: {TRACES_PER_HOUR} traces per hour per visitor; asking for the same trace within 10 minutes reuses the earlier run. {formatNumber(resultsLeft)} probe results left in today&apos;s
          shared budget (resets 00:00 UTC). Results are public at their link.
        </p>
      </header>

      {recent.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-borders bg-foreground">
          <h2 className="border-b border-borders px-5 py-3 font-semibold">Your recent traces</h2>
          <ul className="divide-y divide-borders/70">
            {recent.map((trace) => (
              <li key={trace.id}>
                <Link href={traceHref(trace.id)} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-background/50">
                  <span>
                    <span className="font-mono">{trace.target}</span>
                    <span className="text-muted"> from {sourceName(trace.sourceType, trace.sourceValue)}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {trace.results} {trace.results === 1 ? "probe" : "probes"} · {formatTime(trace.requestedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
