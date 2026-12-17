export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Iperf3Detail from "@/components/iperf3/Iperf3Detail";
import { getIperf3DailyHealth, getIperf3Events, getIperf3Server } from "@/lib/iperf3/queries";
import { getCachedGlobeMarkers } from "@/lib/overview";
import { parseId } from "@/lib/id";
import { iperf3Href } from "@/lib/links";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const id = parseId((await params).id);
  const server = id === null ? undefined : await getIperf3Server(id);
  return server
    ? {
        title: `${server.host} public iperf3 server`,
        description: `Public iperf3 server ${server.host}${server.city ? ` in ${[server.city, server.country].filter(Boolean).join(", ")}` : ""}: is it up, open ports, 30-day uptime and ready-to-run iperf3 commands for bandwidth testing.`,
        alternates: { canonical: iperf3Href(server.id) },
      }
    : {};
}

export default async function Iperf3ServerPage({ params }: Params) {
  const { id: slug } = await params;
  const id = parseId(slug);
  const server = id === null ? undefined : await getIperf3Server(id);
  if (!server || String(server.id) !== slug) notFound();
  const [events, checks, markers] = await Promise.all([getIperf3Events(server.id), getIperf3DailyHealth(server.id), getCachedGlobeMarkers()]);

  return (
    <section className="py-10">
      <Iperf3Detail server={server} events={events} checks={checks} markers={markers} />
    </section>
  );
}
