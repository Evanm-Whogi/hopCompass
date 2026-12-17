import type { Metadata } from "next";
import Link from "next/link";
import Card from "@/components/Card";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `What ${SITE_NAME} collects when you browse, search or run a traceroute: no accounts, no ads, no analytics trackers. Cookies, hashed IPs and third parties explained.`,
  alternates: { canonical: "/privacy" },
};

// Keep in step with the code: trace_visitor cookie and hashes (src/lib/atlas/measure.ts), theme cookie, watchlist localStorage, searches, page views.
const sections: [string, React.ReactNode][] = [
  [
    "The short version",
    <>{SITE_NAME} has no accounts, no ads and no third-party analytics or tracking scripts. It does not sell or share personal data. The few things it does keep are listed below, with why.</>,
  ],
  [
    "Traceroutes you run",
    <>
      <p>
        When you start a traceroute, the app stores the target you entered, its resolved IP address, the options you chose and the results. Each run gets a public page at its own link, so anyone you
        share it with can see it. Runs are kept so those links keep working.
      </p>
      <p className="mt-3">
        To enforce the hourly limit and stop abuse, the app stores a salted, one-way hash of your IP address with each run, never the address itself. It also sets a <code>trace_visitor</code> cookie
        (a random id, httpOnly, one year) and stores only a salted hash of it, so this browser can list its own recent runs on the traceroute page.
      </p>
      <p className="mt-3">
        Traceroutes are run by{" "}
        <a href="https://atlas.ripe.net" className="text-accent hover:underline" rel="noopener noreferrer" target="_blank">
          RIPE Atlas
        </a>
        , operated by the RIPE NCC. The target IP address and results are sent to RIPE Atlas, where measurements are public. Your own IP address is not sent to them.
      </p>
    </>,
  ],
  [
    "Cookies and browser storage",
    <>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <code>theme</code>: remembers light or dark mode (one year).
        </li>
        <li>
          <code>trace_visitor</code>: set only when you run a traceroute, as described above.
        </li>
        <li>Your watchlist is kept in this browser&apos;s local storage and never sent to the server.</li>
      </ul>
    </>,
  ],
  [
    "Searches and page views",
    <>
      Searches on the homepage and map are counted to show recent and trending searches, and only when they match a server, so no free text ends up public. Speedtest server page views are counted per
      server to sort the directory. Neither is linked to you, your IP address or a cookie.
    </>,
  ],
  [
    "Server logs and rate limiting",
    <>
      Like any website, the server and its hosting may log requests (IP address, page, time, browser) for security and debugging. The API rate limit counts requests per IP address in memory only;
      those counts are not stored.
    </>,
  ],
  [
    "Third parties your browser talks to",
    <>
      <ul className="list-disc space-y-2 pl-5">
        <li>
          Map tiles load from{" "}
          <a href="https://openfreemap.org" className="text-accent hover:underline" rel="noopener noreferrer" target="_blank">
            OpenFreeMap
          </a>
          , which sees your IP address like any web request.
        </li>
        <li>The &quot;latency from your browser&quot; test on a speedtest server page connects your browser straight to that server, which sees your IP address. It only runs when you click it.</li>
        <li>Links to other sites (RIPE Atlas, PeeringDB, server sponsors) are governed by those sites&apos; own policies.</li>
      </ul>
    </>,
  ],
  [
    "Your choices",
    <>
      You can clear cookies and local storage at any time in your browser settings. Because IP addresses are stored only as salted hashes, the app cannot look up records by your IP address. To ask
      about a traceroute you ran, get in touch through{" "}
      <a href="https://github.com/Evanm-Whogi" className="text-accent hover:underline" rel="noopener noreferrer" target="_blank">
        GitHub
      </a>{" "}
      and include the runopen an issue on the project&apos;s GitHub (linked in the footer) with its link.apos;s link.
    </>,
  ],
  [
    "Changes",
    <>
      This policy changes when the app does. The date below shows the last update. See also the{" "}
      <Link href="/terms" className="text-accent hover:underline">
        terms of service
      </Link>
      .
    </>,
  ],
];

export default function PrivacyPage() {
  return (
    <div className="container mx-auto max-w-4xl space-y-6 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Legal</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">Privacy policy</h1>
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
