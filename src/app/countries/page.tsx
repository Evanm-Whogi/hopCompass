export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { listMetadata } from "@/lib/site";
import DirectoryPage from "@/components/DirectoryPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return {
    title: "Countries",
    description: "Speedtest servers, iperf3 servers and RIPE Atlas probes by country: find network test servers near you, ranked by count with live health.",
    ...listMetadata("/countries", await searchParams, ["search"]),
  };
}

export default function CountriesPage({ searchParams }: Props) {
  return <DirectoryPage kind="countries" searchParams={searchParams} />;
}
