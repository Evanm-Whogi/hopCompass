import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import { BadgeCard, DailyBars, DailyLegend, DetailHeader, EventList, externalLink, Rows, Status, title } from "@/components/detail";
import { formatDate, formatTime } from "@/lib/format";
import FeedLink from "@/components/FeedLink";
import WatchButton from "@/components/WatchButton";
import LiveGlobe from "@/components/LiveGlobe";
import { probeWorks } from "@/lib/atlas/parse";
import { getAsName, type getProbeDailyHealth, type getProbeEvents, type Probe } from "@/lib/atlas/queries";
import { asnHref, countryHref, probeHref } from "@/lib/links";

// Streams the AS name in from Team Cymru DNS (cached), so the page never waits on it.
async function AsName({ asn }: { asn: number }) {
  const name = await getAsName(asn);
  return name ? <span className="text-muted"> · {name}</span> : null;
}

function Asn({ asn }: { asn: number | null }) {
  if (asn === null) return <>—</>;

  return (
    <span>
      <Link href={asnHref(asn)} className="hover:underline">
        AS{asn}
      </Link>
      <Suspense fallback={null}>
        <AsName asn={asn} />
      </Suspense>
    </span>
  );
}

export default function ProbeDetail({
  probe,
  events,
  health,
  markers,
}: {
  probe: Probe;
  markers: { lat: number; lng: number }[];
  events: Awaited<ReturnType<typeof getProbeEvents>>;
  health: Awaited<ReturnType<typeof getProbeDailyHealth>>;
}) {
  const coordinates = probe.latitude !== null && probe.longitude !== null ? { lat: probe.latitude, lng: probe.longitude } : null;
  const gone = probe.status === "gone";
  // Atlas tags: user tags describe the setup (home, datacentre…); system tags are Atlas's own test results.
  const userTags = probe.tags.filter((tag) => !tag.startsWith("system-"));
  const stats: [string, ReactNode, string][] = [
    ["Status", gone ? "Gone" : probe.status === "connected" ? "Connected" : "Disconnected", `Since ${formatTime(probe.statusSince)}`],
    ["30-day uptime", health.uptime30d === null ? "—" : `${health.uptime30d.toFixed(1)}%`, "Connected time, from status changes"],
    ["IPv4 measurements", probeWorks(probe.tags, 4) ? "Work" : "Not working", "Atlas system check"],
    ["IPv6 measurements", probeWorks(probe.tags, 6) ? "Work" : "Not working", "Atlas system check"],
    ["Type", probe.isAnchor ? "Anchor" : "Probe", probe.isAnchor ? "Datacentre-hosted, always on" : "Hosted by a volunteer"],
    ["Connected since", probe.firstConnectedAt ? formatDate(probe.firstConnectedAt) : "—", "First connection to Atlas"],
  ];

  return (
    <div className="container mx-auto space-y-6">
      <DetailHeader
        badge={`${probe.isAnchor ? "ANCHOR" : "PROBE"} #${probe.id}`}
        stats={stats}
        pills={
          <>
            {gone ? <span className="rounded-full border border-borders px-3 py-1 text-xs text-muted">No longer active on RIPE Atlas</span> : <Status health={probe.health} />}
            <WatchButton service="probe" id={probe.id} />
          </>
        }

        heading={<h1 className="mt-4 text-3xl font-semibold tracking-tight md:text-4xl">{probe.description ?? `RIPE Atlas ${probe.isAnchor ? "anchor" : "probe"} #${probe.id}`}</h1>}

        subtitle={
          <>
            {probe.countryCode ? (
              <Link href={countryHref(probe.countryCode)} className="hover:underline">
                {probe.country}
              </Link>
            ) : (
              "Unknown country"
            )}{" "}
            · {externalLink(`https://atlas.ripe.net/probes/${probe.id}/`, "View on RIPE Atlas")}
          </>
        }

        actions={
          <div>
            {!gone && probe.status === "connected" && (
              <Link href={`/trace?type=probe&value=${probe.id}`} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent/90">
                Trace from this probe
              </Link>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card header={title("Health")} footer={<DailyLegend note="Connected time per UTC day, from the status changes Atlas reports (synced hourly)." />}>
          <DailyBars days={health.days} label="Daily connection status for the last 30 days" />
          <h3 className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold">
            Status changes
            <FeedLink href={`/feed?probe=${probe.id}`} label="Subscribe" title="Atom feed for this probe" />
          </h3>
          <EventList events={events} empty="No status changes recorded yet." />
        </Card>
        <div className="space-y-6">
          <Card header={title("Location")}>
            <LiveGlobe markers={markers} focus={coordinates ? { ...coordinates, health: gone ? null : probe.health } : undefined} className="mx-auto w-full max-w-64" />
            <Rows
              rows={[
                ["Coordinates", coordinates ? `${coordinates.lat.toFixed(3)}, ${coordinates.lng.toFixed(3)} (approximate)` : "Unavailable"],
                ["Country", probe.country ?? "Unknown"],
                ["Last synced", formatTime(probe.lastSyncedAt)],
              ]}
            />
          </Card>
          <BadgeCard badgePath={`/api/probes/badge/${probe.id}`} pagePath={probeHref(probe.id)} alt="RIPE Atlas probe status" noun="probe" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          header={title("Network")}
          footer={<p className="text-xs text-muted">ASNs and prefixes as reported by RIPE Atlas; AS names from Team Cymru. The probe&apos;s own address is not shown.</p>}
        >
          <Rows
            rows={[
              ["IPv4 network", <Asn key="v4" asn={probe.asnV4} />],
              ["IPv4 prefix", probe.prefixV4 ?? "—"],
              ["IPv6 network", <Asn key="v6" asn={probe.asnV6} />],
              ["IPv6 prefix", probe.prefixV6 ?? "—"],
            ]}
          />
        </Card>
        <Card header={title("Tags")} footer={<p className="text-xs text-muted">Set by the probe&apos;s host on RIPE Atlas.</p>}>
          {userTags.length ? (
            <ul className="flex flex-wrap gap-2">
              {userTags.map((tag) => (
                <li key={tag}>
                  <Link href={`/probes?search=${encodeURIComponent(tag)}`} className="inline-block rounded border border-borders px-2 py-1 text-xs hover:border-accent hover:text-accent">
                    {tag}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No tags.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
