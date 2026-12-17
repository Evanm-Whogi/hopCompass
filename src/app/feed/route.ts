import { requireEnv } from "@/lib/env";
import { toAtom, type FeedEntry } from "@/lib/feed";
import { getProbe, getProbeEvents } from "@/lib/atlas/queries";
import { healthLabel, serverHref, type Health } from "@/lib/discover";
import { getIperf3Events, getIperf3Server } from "@/lib/iperf3/queries";
import { getRecentServiceEvents } from "@/lib/overview";
import { getActivity, getServer } from "@/lib/speedtest/queries";
import { iperf3Href, probeHref, speedtestHref } from "@/lib/links";
import { regionNames } from "@/lib/format";
import { parseId } from "@/lib/id";

const status = (health: Health) => (health ? healthLabel[health] : "Unknown");

// Atom feed of status changes from this app's monitors (speedtest and iperf3): /feed, /feed?country=<ISO code>,
// or one item: /feed?server=<speedtest id>, /feed?iperf3=<id>, /feed?probe=<Atlas probe id> (status as Atlas reports it).
// Probes are only in single-probe feeds, like the event lists on Home: thousands of them would drown the rest.
export async function GET(request: Request) {
  const base = requireEnv("SITE_URL");
  const params = new URL(request.url).searchParams;
  const error = (message: string, status: number) => new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const entry = (href: string, eventId: number, title: string, updated: Date, summary: string): FeedEntry => ({
    id: `${base}${href}?activity=${eventId}`,
    title,
    link: `${base}${href}`,
    updated,
    summary,
  });

  let title = "Server status changes";
  let link = `${base}/`;
  let query = "";
  let entries: FeedEntry[];
  const [param, value] = [...params].find(([name]) => ["server", "iperf3", "probe", "country"].includes(name)) ?? [];
  if (param === "server" || param === "iperf3" || param === "probe") {
    const id = parseId(value!);
    query = `?${param}=${id}`;
    if (param === "server") {
      const server = id === null ? undefined : await getServer(id);
      if (!server) return error("Unknown server", 404);
      title = `Status changes: ${server.sponsor}, ${server.city} (#${server.id})`;
      link = `${base}${speedtestHref(server.id)}`;
      entries = (await getActivity(server.id, 50)).map((row) =>
        entry(speedtestHref(server.id), row.id, `${server.sponsor} (${server.city}, ${server.country}): ${status(row.health)}`, row.occurredAt, row.note),
      );
    } else if (param === "iperf3") {
      const server = id === null ? undefined : await getIperf3Server(id);
      if (!server) return error("Unknown iperf3 server", 404);
      title = `Status changes: ${server.host} (iperf3 #${server.id})`;
      link = `${base}${iperf3Href(server.id)}`;
      entries = (await getIperf3Events(server.id, 50)).map((row) =>
        entry(iperf3Href(server.id), row.id, `${server.provider ?? server.host} (iperf3 #${server.id}): ${status(row.health)}`, row.occurredAt, row.note),
      );
    } else {
      const probe = id === null ? undefined : await getProbe(id);
      if (!probe) return error("Unknown probe", 404);
      const name = probe.description ?? `Atlas probe #${probe.id}`;
      title = `Status changes: ${name} (probe #${probe.id})`;
      link = `${base}${probeHref(probe.id)}`;
      entries = (await getProbeEvents(probe.id, 50)).map((row) => entry(probeHref(probe.id), row.id, `${name} (probe #${probe.id}): ${status(row.health)}`, row.occurredAt, row.note));
    }
  } else {
    let codes;
    if (param === "country") {
      if (!/^[a-z]{2}$/i.test(value!)) return error("Country must be a two-letter ISO code, e.g. DE", 400);
      const code = value!.toUpperCase();
      codes = [code];
      query = `?country=${code}`;
      title = `Server status changes in ${regionNames.of(code) ?? code}`;
      link = `${base}/country/${code}`;
    }

    // Speedtest entry ids keep their earlier form (/speedtest/<id>?activity=<event id>), so readers don't see old entries as new.
    entries = (await getRecentServiceEvents(50, { codes })).map((row) => entry(serverHref(row), row.eventId, `${row.name} (${row.place}): ${status(row.health)}`, row.occurredAt, row.note));
  }

  const xml = toAtom({ id: `${base}/feed${query}`, title, link, self: `${base}/feed${query}`, fallback: new Date(0), entries });

  // Feed readers poll; five minutes keeps them off the database without hiding changes for long.
  return new Response(xml, { headers: { "Content-Type": "application/atom+xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
