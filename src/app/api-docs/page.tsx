import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import CopyField from "@/components/CopyField";
import { requireEnv } from "@/lib/env";
import { ranges, regions } from "@/lib/insights";
import { RATE_LIMIT, RATE_WINDOW_MS } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Public API",
  description: "Free public API for speedtest servers, iperf3 servers and RIPE Atlas probes: server directory, health and uptime, status badges, Atom feeds, CSV exports and traceroutes.",
  alternates: { canonical: "/api-docs" },
};

type Param = [name: string, description: ReactNode];

type Endpoint = { path: string; summary: ReactNode; params?: Param[]; example: string; response?: string; returns: string; method?: "POST"; body?: string };

const endpoints: Endpoint[] = [
  {
    path: "/api/speedtest/servers",
    returns: "JSON",
    summary: "Search and page through the directory, 10 servers per page.",
    params: [
      ["search", "Matches sponsor, host, city, country, IPv4/IPv6 address, ASN name; a number also matches the server ID or ASN (AS3320 works too)."],
      [
        "health",
        <>
          One of <code>online</code>, <code>degraded</code>, <code>offline</code>, <code>unknown</code> (never checked).
        </>,
      ],
      [
        "ipType",
        <>
          <code>ipv4</code> or <code>ipv6</code>: reachable over that family.
        </>,
      ],
      ["country", "Country name, exactly as listed (e.g. Germany)."],
      ["countryCode", "Two-letter ISO code, upper case (e.g. DE)."],
      ["asn", "Network number (e.g. 3320)."],
      ["sponsor", "Sponsor name, exact match."],
      ["page", "Page number, from 1."],
      [
        "sort",
        <>
          <code>views</code> (default), <code>id</code>, <code>sponsor</code>, <code>host</code>, <code>health</code>, <code>location</code>.
        </>,
      ],
      [
        "direction",
        <>
          <code>ascending</code> or <code>descending</code>.
        </>,
      ],
    ],
    example: "/api/speedtest/servers?countryCode=DE&health=online&page=1",
    response: `{
  "servers": [
    { "id": 252, "city": "Guatemala", "country": "Guatemala", "sponsor": "Tigo Guatemala",
      "host": "speedtest1.tigo.net.gt:8080", "ipv4": true, "ipv6": false, "health": "online", "viewCount": 3 }
  ],
  "total": 187,
  "page": 1
}`,
  },
  {
    path: "/api/speedtest/servers/{id}",
    returns: "JSON",
    summary: "One server's stored details and latest health. 404 if the ID is unknown.",
    example: "/api/speedtest/servers/252",
    response: `{
  "id": 252, "sponsor": "Tigo Guatemala", "city": "Guatemala", "country": "Guatemala", "countryCode": "GT",
  "host": "speedtest1.tigo.net.gt:8080", "health": "online", "ipv4": true, "ipv6": false, "tls": null,
  "ipv4Address": "181.174.127.130", "ipv6Address": "2803:c800:0:5d::2", "asn": 23243, "asnName": "COMCEL GUATEMALA S.A., GT",
  "uptime30d": 100, "latitude": 14.64, "longitude": -90.51,
  "firstSeenAt": "2026-11-20T03:00:12.000Z", "lastCheckedAt": "2026-11-28T08:19:02.000Z"
}`,
  },
  {
    path: "/api/iperf3/servers",
    returns: "JSON",
    summary: "Every active public iperf3 server (a few hundred, unpaged): host, port range, client options, location, network and health from iperf3 handshakes.",
    example: "/api/iperf3/servers",
    response: `{ "servers": [{ "id": 12, "host": "speedtest.example.net", "portMin": 5201, "portMax": 5210, "source": "list", "options": "-R,-6",
    "capacity": "10", "provider": "Example", "countryCode": "DE", "country": "Germany", "city": "Frankfurt", "health": "online", "uptime30d": 99.2, ... }] }`,
  },
  { path: "/api/iperf3/servers/{id}", returns: "JSON", summary: "One iperf3 server's stored details and latest health. 404 if the ID is unknown.", example: "/api/iperf3/servers/1" },
  {
    path: "/api/directory",
    returns: "JSON",
    summary:
      "Speedtest servers, iperf3 servers and Atlas probes in one list, 10 per page, most viewed first. Each row has a service (speedtest, iperf3 or probe); views are speedtest only, and probes have no host or city.",
    params: [
      ["search", "Matches each service's names, hosts, locations, addresses or networks; a number also matches an ID or AS number."],
      [
        "health",
        <>
          <code>online</code>, <code>degraded</code>, <code>offline</code> or <code>unknown</code>.
        </>,
      ],
      [
        "ipType",
        <>
          <code>ipv4</code> or <code>ipv6</code>.
        </>,
      ],
      ["country", "Country name, e.g. Germany."],
      [
        "sort",
        <>
          <code>id</code>, <code>sponsor</code>, <code>host</code>, <code>location</code>, <code>health</code> or <code>views</code>.
        </>,
      ],
      [
        "direction",
        <>
          <code>ascending</code> or <code>descending</code>.
        </>,
      ],
      ["page", "Page number, from 1."],
    ],
    example: "/api/directory?search=frankfurt",
  },
  {
    path: "/api/probes",
    returns: "JSON",
    summary: "Active RIPE Atlas probes (connected or disconnected), 25 per page, anchors first. Synced hourly from Atlas; probe addresses are not included.",
    params: [
      ["search", "Matches description, country, prefix or a tag; a number also matches the probe ID or AS number (AS3320 works too)."],
      ["country", "Two-letter ISO code (e.g. DE)."],
      [
        "status",
        <>
          <code>connected</code> or <code>disconnected</code>.
        </>,
      ],
      [
        "anchor",
        <>
          <code>true</code>: anchors only.
        </>,
      ],
      ["page", "Page number, from 1."],
    ],
    example: "/api/probes?country=DE&status=connected",
  },
  {
    path: "/api/probes/{id}",
    returns: "JSON",
    summary: "One probe's stored details: status and since when, ASNs, prefixes, approximate location and Atlas tags. 404 if unknown.",
    example: "/api/probes/1",
  },
  {
    path: "/api/trace",
    method: "POST",
    returns: "JSON",
    summary: (
      <>
        Starts a one-off RIPE Atlas traceroute (3 packets per hop; ICMP, UDP or TCP) to a public host or IP and returns its <code>id</code> and page <code>url</code>. 15 new traces per hour per IP, a
        shared daily budget, and the same request within 10 minutes returns the earlier run (200 instead of 201). 400 for bad input or a private target, 429 over the hourly limit, 503 when the budget
        is used up or Atlas limits are reached.
      </>
    ),
    params: [
      ["target", "Hostname or IP address (JSON body)."],
      [
        "af",
        <>
          <code>4</code> (default) or <code>6</code>; ignored for IP literals.
        </>,
      ],
      [
        "from",
        <>
          <code>{"{ type, value }"}</code>: <code>area</code> (<code>WW</code>, <code>West</code>, <code>North-Central</code>, <code>South-Central</code>, <code>North-East</code>,{" "}
          <code>South-East</code>), <code>country</code> (ISO code), <code>asn</code>, or <code>probe</code> (probe ID).
        </>,
      ],
      ["count", "Probes, 1 to 5 (always 1 for a single probe). Default 3."],
      [
        "protocol",
        <>
          <code>ICMP</code> (default), <code>UDP</code> or <code>TCP</code>. Try TCP when a host drops ICMP.
        </>,
      ],
      ["port", "TCP only: destination port, default 443."],
    ],
    example: "/api/trace",
    body: '{"target":"example.com","from":{"type":"country","value":"DE"},"count":3}',
    response: '{ "id": 247735083, "reused": false, "url": "/trace/247735083" }',
  },
  {
    path: "/api/trace/{id}",
    returns: "JSON",
    summary: (
      <>
        A traceroute run: target, source, status and each probe&apos;s hops (every reply&apos;s IP and RTT; <code>null</code> RTT means no reply), plus probe locations and hop places (RIPE IPmap) and
        ASNs. Poll every few seconds until <code>completed</code> is true; finished runs are cached for a day.
      </>
    ),
    example: "/api/trace/247735083",
  },
  {
    path: "/api/status",
    returns: "JSON",
    summary: "How fresh the data is: the newest health check, the last import, when the next weekly import runs, and the server's current time to compare them with.",
    example: "/api/status",
    response: `{ "lastCheckAt": "2026-11-29T06:59:14.074Z", "lastImportAt": "2026-11-29T06:55:44.221Z", "nextImportAt": "2026-11-30T03:00:00.000Z", "now": "2026-11-29T07:00:02.512Z" }`,
  },
  {
    path: "/api/speedtest/badge/{id}",
    returns: "SVG",
    summary: "Status badge (health and 30-day uptime) for embedding. Each server page has copy-ready Markdown and HTML. Cached 5 minutes.",
    example: "/api/speedtest/badge/252",
  },
  { path: "/api/iperf3/badge/{id}", returns: "SVG", summary: "The same badge for an iperf3 server (handshake health and 30-day uptime).", example: "/api/iperf3/badge/1" },
  {
    path: "/api/probes/badge/{id}",
    returns: "SVG",
    summary: "The same badge for a RIPE Atlas probe: connected status and 30-day connected time, as Atlas reports them.",
    example: "/api/probes/badge/6307",
  },
  {
    path: "/feed",
    returns: "Atom",
    summary: "The latest 50 status changes from this site's speedtest and iperf3 checks. Point any feed reader at it. Cached 5 minutes.",
    params: [
      ["server", "Only this speedtest server ID."],
      ["iperf3", "Only this iperf3 server ID."],
      ["probe", "Only this RIPE Atlas probe ID (status as Atlas reports it)."],
      ["country", "Only this two-letter ISO country code (e.g. DE)."],
    ],
    example: "/feed?country=DE",
  },
  {
    path: "/insights/export",
    returns: "CSV",
    summary: "The numbers on the Insights page as a spreadsheet.",
    params: [
      [
        "region",
        <>
          {Object.keys(regions).map((key, index) => (
            <span key={key}>
              {index ? ", " : ""}
              <code>{key}</code>
            </span>
          ))}
          . Default: all regions.
        </>,
      ],
      [
        "range",
        <>
          {Object.keys(ranges).map((key, index) => (
            <span key={key}>
              {index ? ", " : ""}
              <code>{key}</code>
            </span>
          ))}
          : the window for servers added, retired, status changes and traceroutes.
        </>,
      ],
    ],
    example: "/insights/export?region=europe&range=30d",
  },
];

export default function ApiDocs() {
  const base = requireEnv("SITE_URL");

  return (
    <div className="container mx-auto max-w-4xl space-y-6 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Developers</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Public API</h1>
        <p className="mt-2 text-muted">
          No key needed. <code>GET</code> endpoints allow cross-origin requests, so you can call them from a browser. The one <code>POST</code> (starting a traceroute) does not: call it from a server
          or the command line.
        </p>
      </header>

      <Card header={<h2 className="text-lg font-semibold">Rules</h2>}>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>
            <strong>Rate limit:</strong> {RATE_LIMIT} requests per {RATE_WINDOW_MS / 60_000} minute per IP address, shared across all endpoints. Every response carries <code>RateLimit-Limit</code>,{" "}
            <code>RateLimit-Remaining</code> and <code>RateLimit-Reset</code> (seconds). Over the limit you get <code>429 Too Many Requests</code> with a <code>Retry-After</code> header.
          </li>
          <li>
            <strong>Freshness:</strong> health checks run every minute, a batch of servers at a time: each speedtest server is checked every few hours, each iperf3 server about every 15 minutes.
            Speedtest servers are re-imported weekly, iperf3 servers daily and Atlas probe status hourly. Poll <code>/api/status</code> or the feeds rather than every server.
          </li>
          <li>
            <strong>What the numbers mean:</strong> speedtest and iperf3 health and latency come from TCP connections (and iperf3 handshakes) opened by this site; Atlas probe status comes from RIPE
            Atlas. They are not ICMP ping and not a speed test, and coordinates are city-level approximations.
          </li>
          <li>
            Timestamps are ISO 8601 in UTC. Unknown values are <code>null</code>.
          </li>
          <li>
            <strong>Deprecated paths:</strong> <code>/api/servers</code>, <code>/api/servers/{"{id}"}</code> and <code>/api/badge/{"{id}"}</code> still answer with the same data, but new code should
            use the <code>/api/speedtest/…</code> paths above.
          </li>
        </ul>
      </Card>

      {endpoints.map((endpoint) => (
        <Card
          key={endpoint.path}
          header={
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded bg-accent/10 px-2 py-0.5 font-mono text-xs font-semibold text-accent">{endpoint.method ?? "GET"}</span>
              <h2 className="font-mono text-base font-semibold">{endpoint.path}</h2>
              <span className="ml-auto text-xs text-muted">{endpoint.returns}</span>
            </div>
          }
        >
          <p className="text-sm">{endpoint.summary}</p>
          {endpoint.params && (
            <table className="mt-4 w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th scope="col" className="w-32 py-2 font-medium">
                    Parameter
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Meaning (all optional)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borders border-t border-borders">
                {endpoint.params.map(([name, description]) => (
                  <tr key={name}>
                    <td className="py-2 align-top font-mono text-xs">{name}</td>
                    <td className="py-2 text-muted">{description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-4 mb-1 text-xs text-muted">Example</p>
          <CopyField
            value={endpoint.body ? `curl -X POST -H "content-type: application/json" -d '${endpoint.body}' "${base}${endpoint.example}"` : `curl "${base}${endpoint.example}"`}

            label={`Example request for ${endpoint.path}`}
          />
          {endpoint.response && (
            <pre className="mt-3 overflow-x-auto rounded-lg border border-borders bg-background p-3 text-xs">
              <code>{endpoint.response}</code>
            </pre>
          )}
        </Card>
      ))}
      <p className="text-sm text-muted">
        Building something on this? The{" "}
        <Link href="/countries" className="text-accent hover:underline">
          browse pages
        </Link>{" "}
        show the same data for people.
      </p>
    </div>
  );
}
