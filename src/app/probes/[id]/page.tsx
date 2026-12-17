export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProbeDetail from "@/components/probes/ProbeDetail";
import { getCachedGlobeMarkers } from "@/lib/overview";
import { getProbe, getProbeDailyHealth, getProbeEvents } from "@/lib/atlas/queries";
import { parseId } from "@/lib/id";
import { probeHref } from "@/lib/links";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const id = parseId((await params).id);
  const probe = id === null ? undefined : await getProbe(id);
  return probe
    ? {
        title: `RIPE Atlas ${probe.isAnchor ? "anchor" : "probe"} #${probe.id}`,
        description: `${probe.description ?? `RIPE Atlas probe ${probe.id}`}${probe.country ? ` in ${probe.country}` : ""}: connection status, network (ASN), 30-day uptime history, and a traceroute you can run from it.`,
        alternates: { canonical: probeHref(probe.id) },
      }
    : {};
}

export default async function ProbePage({ params }: Params) {
  const { id: slug } = await params;
  const id = parseId(slug);
  const probe = id === null ? undefined : await getProbe(id);
  if (!probe || String(probe.id) !== slug) notFound();
  const [events, health, markers] = await Promise.all([getProbeEvents(probe.id), getProbeDailyHealth(probe.id), getCachedGlobeMarkers()]);

  return (
    <section className="py-10">
      <ProbeDetail probe={probe} events={events} health={health} markers={markers} />
    </section>
  );
}
