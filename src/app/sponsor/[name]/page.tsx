export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import BrowsePage from "@/components/BrowsePage";
import { sponsorHref } from "@/lib/links";
import { getBrowseSummary, getCountries, getServerPage } from "@/lib/speedtest/queries";

const sponsorName = async (params: Promise<{ name: string }>) => decodeURIComponent((await params).name).slice(0, 200);

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const name = await sponsorName(params).catch(() => "Sponsor");
  return {
    title: `${name} Speedtest servers`,
    description: `Ookla speedtest servers hosted by ${name}: live health, uptime, TCP connect latency, countries and networks.`,
    alternates: { canonical: sponsorHref(name) },
  };
}

export default async function SponsorPage({ params }: { params: Promise<{ name: string }> }) {
  const sponsor = await sponsorName(params).catch(() => notFound());
  const [summary, initial, countries] = await Promise.all([getBrowseSummary({ sponsor }), getServerPage({ sponsor }), getCountries()]);

  if (!summary) notFound();

  return (
    <BrowsePage
      eyebrow="Sponsor"
      title={sponsor}
      summary={summary}
      show={["countries", "cities", "asns"]}
      initial={initial}
      scope={{ sponsor }}
      countries={countries}
      actions={[{ href: `/discover?search=${encodeURIComponent(sponsor)}`, label: "View on map" }]}
    />
  );
}
