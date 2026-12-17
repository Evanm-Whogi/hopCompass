export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TraceView from "@/components/trace/TraceView";
import { getMeasurement, refreshMeasurement, traceView } from "@/lib/atlas/measure";
import { requireEnv } from "@/lib/env";
import { parseId } from "@/lib/id";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const id = parseId((await params).id);
  const row = id === null ? undefined : await getMeasurement(id);
  // Visitor-run results: shareable by link, but not pages to index.
  return row
    ? {
        title: `Traceroute to ${row.target}`,
        description: `Traceroute and MTR to ${row.target} (${row.targetIp}) from RIPE Atlas probes, with the path on a map.`,
        robots: { index: false, follow: true },
      }
    : {};
}

export default async function TraceResultPage({ params }: Params) {
  const id = parseId((await params).id);
  const row = id === null ? undefined : await refreshMeasurement(id);
  if (!row) notFound();
  const styles = { light: requireEnv("MAP_STYLE_LIGHT_URL"), dark: requireEnv("MAP_STYLE_DARK_URL") };

  return (
    <section className="py-10">
      <TraceView initial={await traceView(row)} styles={styles} />
    </section>
  );
}
