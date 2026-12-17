import type { ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import HealthIcon from "@/components/HealthIcon";
import RankedList from "@/components/RankedList";
import Iperf3Table from "@/components/iperf3/Iperf3Table";
import Table from "@/components/Table";
import type { getProbePage } from "@/lib/atlas/queries";
import type { Iperf3ListItem } from "@/lib/iperf3/queries";
import { asnHref, countryHref, probeHref, sponsorHref } from "@/lib/links";
import type { getBrowseSummary, getServerPage } from "@/lib/speedtest/queries";
import type { Health } from "@/lib/discover";
import { formatNumber as n } from "@/lib/format";

type Summary = NonNullable<Awaited<ReturnType<typeof getBrowseSummary>>>;
const link = "hover:underline focus-visible:outline-2 focus-visible:outline-accent";

type BrowseList = "countries" | "cities" | "sponsors" | "asns";
const lists: Record<BrowseList, { title: string; rows: (summary: Summary) => { label: ReactNode; value: number }[] }> = {
  countries: {
    title: "Countries",
    rows: (summary) =>
      summary.countries.slice(0, 8).map((row) => ({
        label: (
          <Link href={countryHref(row.code)} className={link}>
            {row.name}
          </Link>
        ),
        value: row.total,
      })),
  },
  cities: {
    title: "Cities",
    rows: (summary) =>
      summary.cities.map((row) => ({
        label: (
          <>
            {row.name} <span className="text-muted">· {row.country}</span>
          </>
        ),
        value: row.total,
      })),
  },
  sponsors: {
    title: "Sponsors",
    rows: (summary) =>
      summary.sponsors.map((row) => ({
        label: (
          <Link href={sponsorHref(row.name)} className={link}>
            {row.name}
          </Link>
        ),
        value: row.total,
      })),
  },
  asns: {
    title: "Networks",
    rows: (summary) =>
      summary.asns.map((row) => ({
        label: (
          <Link href={asnHref(row.asn)} className={link}>
            AS{row.asn}
            {row.name && <span className="text-muted"> · {row.name}</span>}
          </Link>
        ),
        value: row.total,
      })),
  },
};

// [label, value, health state for the icon; undefined = no icon]
export type Tile = readonly [string, number, Health | undefined];

// Header shared by the browse pages: eyebrow, title, count tiles and action links.
export function BrowseHeader({ eyebrow, title, subtitle, tiles, actions = [] }: { eyebrow: string; title: string; subtitle?: ReactNode; tiles: Tile[]; actions?: { href: string; label: string }[] }) {
  return (
    <header className="rounded-xl border border-borders bg-foreground p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{eyebrow}</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2 text-muted">{subtitle}</p>}
      <dl className={`mt-5 grid grid-cols-2 gap-3 ${tiles.length > 4 ? "sm:grid-cols-5" : "sm:grid-cols-4"}`}>
        {tiles.map(([label, value, state]) => (
          <div key={label} className="rounded-lg border border-borders bg-background/50 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted">
              {state !== undefined && <HealthIcon health={state} />}
              {label}
            </dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(value)}</dd>
          </div>
        ))}
      </dl>
      {actions.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-2">
          {actions.map((action) => (
            <Link key={action.href} href={action.href} className="rounded border border-borders px-3 py-1.5 text-xs font-medium hover:border-accent hover:text-accent">
              {action.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}

type Probes = { page: Awaited<ReturnType<typeof getProbePage>>; connected: number; listHref: string; traceHref: string };

// Probes in scope: counts, the first page (anchors first) and links to the full list and to a trace from them.
function ProbeSection({ probes }: { probes: Probes }) {
  return (
    <section id="probes" className="container mx-auto scroll-mt-20">
      <Card
        header={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">RIPE Atlas probes ({n(probes.page.total)})</h2>
              <p className="mt-1 text-xs text-muted">{n(probes.connected)} connected now. Probes are where traceroutes run from.</p>
            </div>
            <div className="flex gap-2 text-xs font-medium">
              <Link href={probes.traceHref} className="rounded bg-accent px-3 py-1.5 text-white hover:bg-accent/90">
                Trace from these probes
              </Link>
              <Link href={probes.listHref} className="rounded border border-borders px-3 py-1.5 hover:border-accent hover:text-accent">
                All probes
              </Link>
            </div>
          </div>
        }
      >
        <ul className="-m-2 grid gap-x-6 text-sm lg:grid-cols-2">
          {probes.page.probes.map((probe) => (
            <li key={probe.id}>
              <Link href={probeHref(probe.id)} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-background focus-visible:outline-2 focus-visible:outline-accent">
                <HealthIcon health={probe.health} />
                <span className="min-w-0 flex-1 truncate">{probe.description ?? `Probe #${probe.id}`}</span>
                <span className="shrink-0 font-mono text-xs text-muted">
                  {probe.isAnchor ? "anchor " : ""}#{probe.id}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

// Shared layout for /country, /asn and /sponsor: header with health counts, top lists, the scoped speedtest directory,
// then (country and network pages) the iperf3 servers and Atlas probes in scope. summary is null when there are no speedtest servers.
export default function BrowsePage({
  eyebrow,
  title,
  subtitle,
  summary,
  show,
  actions,
  initial,
  scope,
  countries,
  iperf3 = [],
  probes,
}: {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  summary: Summary | null;
  show: BrowseList[];
  actions: { href: string; label: string }[];
  initial: Awaited<ReturnType<typeof getServerPage>>;
  scope: Record<string, string>;
  countries: string[];
  iperf3?: Iperf3ListItem[];
  probes?: Probes;
}) {
  const tiles: Tile[] = summary
    ? [
        ["Speedtest servers", summary.total, undefined],
        ["Healthy", summary.health.online, "online"],
        ["Degraded", summary.health.degraded, "degraded"],
        ["Unreachable", summary.health.offline, "offline"],
        ["Not checked", summary.health.notChecked, null],
      ]
    : [
        ["Speedtest servers", 0, undefined],
        ["iperf3 servers", iperf3.length, undefined],
        ["Atlas probes", probes?.page.total ?? 0, undefined],
        ["Probes connected", probes?.connected ?? 0, "online"],
      ];
  const iperf3Countries = [...new Set(iperf3.flatMap((server) => server.country ?? []))].sort();
  // Jump links to each service's section on this page.
  const sections = [
    ...(summary ? [{ href: "#speedtest", label: `Speedtest servers (${n(summary.total)})` }] : []),
    ...(iperf3.length ? [{ href: "#iperf3", label: `iperf3 servers (${n(iperf3.length)})` }] : []),
    ...(probes?.page.total ? [{ href: "#probes", label: `Atlas probes (${n(probes.page.total)})` }] : []),
  ];

  return (
    <div className="space-y-8 py-8">
      <div className="container mx-auto space-y-6">
        <BrowseHeader eyebrow={eyebrow} title={title} subtitle={subtitle} tiles={tiles} actions={[...(sections.length > 1 ? sections : []), ...actions]} />
        {summary && (
          <div className={`grid gap-6 ${show.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
            {show.map((key) => (
              <Card key={key} header={<h2 className="text-lg font-semibold">{lists[key].title}</h2>}>
                <RankedList rows={lists[key].rows(summary)} />
              </Card>
            ))}
          </div>
        )}
      </div>
      {summary && (
        <section id="speedtest" className="scroll-mt-20">
          <Table initial={initial} countries={countries} scope={scope} title={`Speedtest servers (${n(summary.total)})`} />
        </section>
      )}
      {iperf3.length > 0 && (
        <section id="iperf3" className="scroll-mt-20">
          <Iperf3Table servers={iperf3} countries={iperf3Countries.length > 1 ? iperf3Countries : []} title={`iperf3 servers (${n(iperf3.length)})`} />
        </section>
      )}
      {probes && probes.page.total > 0 && <ProbeSection probes={probes} />}
    </div>
  );
}
