export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { listMetadata } from "@/lib/site";
import DirectoryPage from "@/components/DirectoryPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return {
    title: "Networks (ASNs)",
    description: "Networks (ASNs) hosting Ookla speedtest servers, public iperf3 servers or RIPE Atlas probes, ranked by count with live health.",
    ...listMetadata("/networks", await searchParams, ["search"]),
  };
}

export default function NetworksPage({ searchParams }: Props) {
  return <DirectoryPage kind="networks" searchParams={searchParams} />;
}
