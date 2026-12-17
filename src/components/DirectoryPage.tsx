import type { ReactNode } from "react";
import Link from "next/link";
import Form from "next/form";
import { notFound } from "next/navigation";
import Card from "@/components/Card";
import { BrowseHeader } from "@/components/BrowsePage";
import { asnHref, countryHref, sponsorHref } from "@/lib/links";
import { getDirectory, type DirectoryKind } from "@/lib/overview";
import { formatNumber as n } from "@/lib/format";

const copy: Record<DirectoryKind, { title: string; noun: string; subtitle: string; placeholder: string }> = {
  countries: {
    title: "Countries",
    noun: "Countries",
    subtitle: "Every country with a speedtest server, iperf3 server or RIPE Atlas probe, by count. Each page shows live health and every service there.",
    placeholder: "Search countries...",
  },
  networks: {
    title: "Networks",
    noun: "Networks",
    subtitle: "Networks (ASNs) hosting speedtest servers, iperf3 servers or RIPE Atlas probes: the servers' origin ASN, and the ASN Atlas reports for each probe.",
    placeholder: "Search by name or AS number...",
  },
  sponsors: { title: "Sponsors", noun: "Sponsors", subtitle: "Organisations sponsoring speedtest servers, by number of servers hosted.", placeholder: "Search sponsors..." },
};

function label(kind: DirectoryKind, row: { key: string; name: string | null }): [string, ReactNode] {
  if (kind === "countries")
    return [
      countryHref(row.key),
      <>
        {row.name} <span className="font-mono text-xs text-muted">{row.key}</span>
      </>,
    ];
  if (kind === "networks")
    return [
      asnHref(Number(row.key)),
      <>
        AS{row.key}
        {row.name && <span className="text-muted"> · {row.name}</span>}
      </>,
    ];
  return [sponsorHref(row.key), row.name];
}

// /countries, /networks and /sponsors: header tiles, a search box and a paged ranking. Plain links and a GET form, so it works without JS.
export default async function DirectoryPage({ kind, searchParams }: { kind: DirectoryKind; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const search = typeof params.search === "string" ? params.search.slice(0, 100) : "";
  const page = Math.max(1, Math.trunc(Number(params.page)) || 1);
  const data = await getDirectory(kind, { search, page });
  if (page > data.pageCount) notFound();
  const path = `/${kind}`;
  const { title, noun, subtitle, placeholder } = copy[kind];
  const href = (target: number) => `${path}?${new URLSearchParams({ ...(search && { search }), ...(target > 1 && { page: String(target) }) })}`;
  const linkClass = "rounded-lg border border-borders bg-foreground px-3 py-2 hover:border-accent focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <div className="container mx-auto space-y-6 py-8">
      <BrowseHeader
        eyebrow="Browse"
        title={title}
        subtitle={subtitle}
        tiles={[
          [noun, data.groups, undefined],
          [kind === "sponsors" ? "Servers" : "Servers & probes", data.health.total, undefined],
          ["Healthy", data.health.online, "online"],
          ["Unreachable", data.health.offline, "offline"],
        ]}
      />
      <Card
        header={
          <Form action={path} className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{search ? `${n(data.groups)} matching "${search}"` : `All ${n(data.groups)}`}</h2>
              <p className="mt-1 text-xs text-muted">{kind === "sponsors" ? "Servers" : "Servers and probes"}, then the share online now</p>
            </div>
            <label className="flex h-9 w-full items-center rounded-lg border border-borders bg-background px-3 focus-within:border-accent sm:w-72">
              <span className="sr-only">{placeholder}</span>
              <input
                name="search"
                type="search"
                defaultValue={search}
                maxLength={100}
                placeholder={placeholder}
                data-search-shortcut
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
              />
            </label>
          </Form>
        }
      >
        {data.rows.length ? (
          // CSS columns flow top to bottom, so the ranking reads down each column in order.
          <ol className={`-m-2 gap-x-6 text-sm ${kind === "countries" ? "sm:columns-2 lg:columns-3" : "lg:columns-2"}`}>
            {data.rows.map((row) => {
              const [target, name] = label(kind, row);
              const breakdown = [
                [row.speedtest, "speedtest"],
                [row.iperf3, "iperf3"],
                [row.probe, row.probe === 1 ? "probe" : "probes"],
              ]
                .filter(([count]) => count)
                .map(([count, noun]) => `${n(count as number)} ${noun}`)
                .join(", ");

              return (
                <li key={row.key} className="break-inside-avoid">
                  <Link href={target} className="flex items-baseline justify-between gap-3 rounded px-2 py-1.5 hover:bg-background focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="min-w-0 truncate">{name}</span>
                    <span className="shrink-0 tabular-nums text-muted" title={`${breakdown}; ${Math.round((100 * row.online) / row.total)}% online`}>
                      <span className="sr-only">{breakdown}; </span>
                      {n(row.total)}
                      <span className="ml-2 inline-block w-10 text-right text-xs">{Math.round((100 * row.online) / row.total)}%</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted">Nothing matches. Try a different search.</p>
        )}
        {data.pageCount > 1 && (
          <nav aria-label={`${title} pages`} className="mt-5 flex items-center justify-end gap-3 text-sm">
            {page > 1 ? (
              <Link href={href(page - 1)} className={linkClass}>
                Previous
              </Link>
            ) : (
              <span className={`${linkClass} opacity-40`} aria-disabled="true">
                Previous
              </span>
            )}
            <span className="text-muted">
              Page {page} of {data.pageCount}
            </span>
            {page < data.pageCount ? (
              <Link href={href(page + 1)} className={linkClass}>
                Next
              </Link>
            ) : (
              <span className={`${linkClass} opacity-40`} aria-disabled="true">
                Next
              </span>
            )}
          </nav>
        )}
      </Card>
    </div>
  );
}
