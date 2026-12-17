export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { listMetadata } from "@/lib/site";
import DirectoryPage from "@/components/DirectoryPage";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return {
    title: "Speedtest server sponsors",
    description: "ISPs and organisations sponsoring Ookla speedtest servers, ranked by servers hosted, with live health.",
    ...listMetadata("/sponsors", await searchParams, ["search"]),
  };
}

export default function SponsorsPage({ searchParams }: Props) {
  return <DirectoryPage kind="sponsors" searchParams={searchParams} />;
}
