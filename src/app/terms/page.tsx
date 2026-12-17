import type { Metadata } from "next";
import Link from "next/link";
import Card from "@/components/Card";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of service",
  description: `Terms for using ${SITE_NAME}, its traceroute tool and public API: acceptable use, data sources, trademarks and no warranty.`,
  alternates: { canonical: "/terms" },
};

const link = "text-accent hover:underline";

const sections: [string, React.ReactNode][] = [
  [
    "Using the site",
    <>
      {SITE_NAME} is a free, independent directory of public network test endpoints with a traceroute tool and a read-only API. By using it you agree to these terms. If you don&apos;t agree, please
      don&apos;t use it.
    </>,
  ],
  [
    "Acceptable use",
    <>
      <ul className="list-disc space-y-2 pl-5">
        <li>Only trace hosts you have a legitimate reason to test. Don&apos;t use the traceroute tool or the API to scan, attack, harass or overload any network or service.</li>
        <li>
          Respect the rate limits described in the{" "}
          <Link href="/api-docs" className={link}>
            API documentation
          </Link>
          . Don&apos;t try to get around them, the daily traceroute budget or the site&apos;s security controls.
        </li>
        <li>Don&apos;t scrape pages in bulk when the API or the sitemap gives you the same data.</li>
      </ul>
    </>,
  ],
  [
    "Data and accuracy",
    <>
      <p>
        Server lists, health, latency and locations are gathered automatically and can be wrong or out of date. Latency is TCP connect time measured from this app, not ICMP ping or a speed test, and
        locations are city-level approximations. Everything is provided as is, for information only.
      </p>
      <p className="mt-3">
        Data comes from third parties under their own terms, including{" "}
        <a href="https://atlas.ripe.net" className={link} rel="noopener noreferrer" target="_blank">
          RIPE Atlas
        </a>{" "}
        (RIPE NCC),{" "}
        <a href="https://iperf3serverlist.net" className={link} rel="noopener noreferrer" target="_blank">
          iperf3serverlist.net
        </a>
        ,{" "}
        <a href="https://www.geonames.org" className={link} rel="noopener noreferrer" target="_blank">
          GeoNames
        </a>{" "}
        (CC BY 4.0), RIPEstat, PeeringDB and OpenFreeMap / OpenStreetMap contributors.
      </p>
    </>,
  ],
  [
    "Trademarks",
    <>
      {SITE_NAME} is not affiliated with, endorsed by or sponsored by Ookla, LLC or the RIPE NCC. Ookla and Speedtest are trademarks of Ookla, LLC, and RIPE Atlas is a trademark of the RIPE NCC. Names
      are used only to describe the servers and probes listed.
    </>,
  ],
  [
    "No warranty and liability",
    <>
      The site and API are provided &quot;as is&quot; and &quot;as available&quot;, without warranties of any kind. They may change, break or go offline at any time. To the extent the law allows, the
      operator is not liable for any loss or damage arising from using the site, its data or its tools.
    </>,
  ],
  [
    "Privacy and changes",
    <>
      How data is handled is described in the{" "}
      <Link href="/privacy" className={link}>
        privacy policy
      </Link>
      . These terms may change; the date below shows the last update, and continuing to use the site means you accept the current version.
    </>,
  ],
];

export default function TermsPage() {
  return (
    <div className="container mx-auto max-w-4xl space-y-6 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Legal</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Terms of service</h1>
        <p className="mt-2 text-muted">Last updated 3 December 2026.</p>
      </header>
      {sections.map(([title, body]) => (
        <Card key={title} header={<h2 className="text-lg font-semibold">{title}</h2>}>
          <div className="text-sm leading-relaxed">{body}</div>
        </Card>
      ))}
    </div>
  );
}
