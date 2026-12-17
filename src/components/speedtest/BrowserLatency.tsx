"use client";

import { useState } from "react";
import Link from "next/link";
import { measureLatency } from "@/lib/browserLatency";
import { speedtestHref } from "@/lib/links";

type Peer = { id: number; sponsor: string; host: string };
type Result = number | null | "pending";

// Click-to-measure on purpose: the connections show the visitor's IP to each server's operator.
export default function BrowserLatency({ id, host, peers }: { id: number; host: string; peers: Peer[] }) {
  const [results, setResults] = useState<Record<number, Result>>({});
  const own = results[id];
  const measure = async () => {
    setResults({ [id]: "pending", ...Object.fromEntries(peers.map((peer) => [peer.id, "pending" as const])) });
    // This server first so its number shows quickly, then nearby ones three at a time.
    const ms = await measureLatency(host);
    setResults((current) => ({ ...current, [id]: ms }));
    const queue = [...peers];
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        for (let peer = queue.shift(); peer; peer = queue.shift()) {
          const value = await measureLatency(peer.host);
          setResults((current) => ({ ...current, [peer.id]: value }));
        }
      }),
    );
  };

  const rows = [{ id, sponsor: "This server" }, ...peers]
    .map((row) => ({ ...row, result: results[row.id] }))
    .sort((a, b) => (typeof a.result === "number" ? a.result : Infinity) - (typeof b.result === "number" ? b.result : Infinity));
  const busy = Object.values(results).includes("pending");

  return (
    <div aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-4xl font-semibold tabular-nums">{typeof own === "number" ? `${own} ms` : own === "pending" ? "…" : "—"}</p>
          <p className="mt-1 text-xs text-muted">{own === null ? "No reply from your browser." : "WebSocket round trip from your browser, median of 5."}</p>
        </div>
        <button
          type="button"
          onClick={measure}
          disabled={busy}
          className="rounded border border-accent/40 bg-accent/10 px-4 py-2 text-sm font-medium text-accent hover:bg-accent/20 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {busy ? "Measuring…" : own === undefined ? "Measure my latency" : "Measure again"}
        </button>
      </div>
      {own !== undefined && peers.length > 0 && (
        <ul className="mt-4 divide-y divide-borders text-sm">
          {rows.map((row) => (
            <li key={row.id} className={`flex items-center justify-between gap-3 py-2 ${row.id === id ? "font-semibold text-accent" : ""}`}>
              {row.id === id ? (
                <span>{row.sponsor}</span>
              ) : (
                <Link href={speedtestHref(row.id)} className="truncate hover:underline">
                  {row.sponsor}
                </Link>
              )}
              <span className="shrink-0 font-mono text-xs">{row.result === "pending" ? "…" : row.result === null ? "no reply" : `${row.result} ms`}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">Opens a connection from your IP to this server{peers.length ? ` and ${peers.length} nearby` : ""}.</p>
    </div>
  );
}
