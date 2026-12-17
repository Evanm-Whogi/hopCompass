import type { NextRequest } from "next/server";
import { parseInsightFilters, ranges, regions, toCsv } from "@/lib/insights";
import { getInsights } from "@/lib/speedtest/queries";

// CSV of the stats the Insights page shows for the same ?region=&range= filters.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const filters = parseInsightFilters({ region: params.get("region") ?? undefined, range: params.get("range") ?? undefined });

  let data;
  try {
    data = await getInsights(filters);
  } catch {
    return new Response("Insights are unavailable", { status: 503 });
  }

  const regionLabel = filters.region ? regions[filters.region].label : "All regions";
  const rangeLabel = ranges[filters.range].label;
  const rows: (string | number | null)[][] = [
    ["section", "label", "value", "detail"],
    ["filter", "region", regionLabel, null],
    ["filter", "range", rangeLabel, null],
    ["summary", "servers indexed", data.total, null],
    ["summary", "countries", data.countries, null],
    ["summary", `added (${rangeLabel})`, data.added, null],
    ["summary", `retired (${rangeLabel})`, data.retiredInRange, null],
    ["summary", "median uptime 30 days (%)", data.medianUptime === null ? null : Number(data.medianUptime.toFixed(2)), null],
    ["summary", "ipv4 reachable", data.ipv4, null],
    ["summary", "ipv6 reachable", data.ipv6, null],
    ["summary", "dual-stack", data.dualStack, null],
    ["summary", "median tcp connect time 24h (ms)", data.latency?.ms == null ? null : Math.round(data.latency.ms), null],
    ["health", "healthy", data.health.online, null],
    ["health", "degraded", data.health.degraded, null],
    ["health", "unreachable", data.health.offline, null],
    ["health", "not checked", data.health.notChecked, null],
    ...data.periods.map((row) => ["added vs retired", row.period, row.added, `${row.retired} retired`]),
    ...data.topCountries.map((row) => ["top countries", row.country, row.total, null]),
    ...data.sponsors.map((row) => ["top sponsors", row.sponsor, row.total, `${row.countries} ${row.countries === 1 ? "country" : "countries"}`]),
    ...data.distances.buckets.map((row) => ["distance to nearest server", row.label, row.count, null]),
    ...data.isolated.map((row) => ["coverage gaps", `${row.city}, ${row.country}`, Math.round(row.km), "km"]),
    ...data.mostViewed.map((row) => ["most viewed", `${row.sponsor} (${row.city})`, row.views, null]),
  ];
  const name = `insights-${filters.region ?? "all"}-${filters.range}.csv`;
  return new Response(toCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` } });
}
