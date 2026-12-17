export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SpeedtestDetail from "@/components/speedtest/SpeedtestDetail";
import { requireEnv } from "@/lib/env";
import { getCachedGlobeMarkers } from "@/lib/overview";
import { getActivity, getDailyHealth, getNearbyServers, getSameHostCount, getServer } from "@/lib/speedtest/queries";
import { parseId } from "@/lib/id";
import { speedtestHref } from "@/lib/links";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const id = parseId(slug);
  const server = id === null ? undefined : await getServer(id);
  if (!server) return {};
  const place = [server.city, server.country].filter(Boolean).join(", ");
  return {
    title: `${server.sponsor}${server.city ? ` - ${server.city}` : ""} Speedtest server #${server.id}`,
    description: `Ookla Speedtest server #${server.id} hosted by ${server.sponsor}${place ? ` in ${place}` : ""}: is it up, 30-day uptime, TCP connect latency, IPv4/IPv6 reachability, host and network details.`,
    alternates: { canonical: speedtestHref(server.id) },
  };
}

export default async function Explore({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const id = parseId(slug);
  const server = id === null ? undefined : await getServer(id);
  if (!server || id === null) notFound();
  const [activity, checks, nearby, sameHost, markers] = await Promise.all([getActivity(id), getDailyHealth(id), getNearbyServers(server, 6), getSameHostCount(server), getCachedGlobeMarkers()]);

  return (
    <>
      <section id="explorer" className="py-10">
        <SpeedtestDetail server={server} activity={activity} checks={checks} nearby={nearby} sameHost={sameHost} markers={markers} siteUrl={requireEnv("SITE_URL")} />
      </section>
    </>
  );
}
