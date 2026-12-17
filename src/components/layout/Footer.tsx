"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { SITE_NAME } from "@/lib/site";

type Status = { lastCheckAt: string | null; lastImportAt: string | null; nextImportAt: string; now: number };
const STALE_MS = 10 * 60_000; // the scheduler runs the monitor every minute, so 10 quiet minutes means it stopped
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function ago(iso: string, now: number) {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ] as const) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }

  return relative.format(seconds, "second");
}

const utc = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default function Footer() {
  const pathname = usePathname();
  const id = pathname.match(/^\/speedtest\/(\d+)\/?$/)?.[1];
  const [location, setLocation] = useState<{ id: string; label: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    fetch(`/api/speedtest/servers/${id}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then(({ city, country }) => setLocation({ id, label: `${city}, ${country}` }))
      .catch(() => {
        if (!controller.signal.aborted) setLocation(null);
      });
    return () => controller.abort();
  }, [id]);

  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    // server time, so a skewed visitor clock can't fake staleness
    const load = () =>
      fetch("/api/status")
        .then((response) => (response.ok ? response.json() : Promise.reject()))
        .then((data) => setStatus({ ...data, now: new Date(data.now).getTime() }))
        .catch(() => setStatus(null));
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  const stale = status !== null && (!status.lastCheckAt || status.now - new Date(status.lastCheckAt).getTime() > STALE_MS);

  return (
    <footer className="border-t border-borders bg-foreground py-3 text-xs text-muted">
      <div className="container mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="flex items-center gap-2">
          <Image src="/images/Logo.png" alt="" width={20} height={20} className="size-5 rounded" />
          {SITE_NAME} <span className="px-1 text-borders">/</span> {id ? `#${id}${location?.id === id ? ` · ${location.label}` : ""}` : "/"}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-right">
          {status && (
            <span title="Health checks run every minute; the speedtest server list is re-imported weekly">
              <span className={stale ? "text-yellow-500" : undefined}>
                {status.lastCheckAt ? `Last check ${ago(status.lastCheckAt, status.now)}` : "No checks yet"}
                {stale && " (monitoring may be paused)"}
              </span>
              {status.lastImportAt && ` · Imported ${ago(status.lastImportAt, status.now)}`} · Next speedtest import {utc(status.nextImportAt)}
            </span>
          )}
          <a href="/api-docs" className="hover:text-primary focus-visible:outline-2 focus-visible:outline-accent">
            API
          </a>
          <span>·</span>
          <a href="/privacy" className="hover:text-primary focus-visible:outline-2 focus-visible:outline-accent">
            Privacy
          </a>
          <span>·</span>
          <a href="/terms" className="hover:text-primary focus-visible:outline-2 focus-visible:outline-accent">
            Terms
          </a>
          <span>·</span>
          <a href="https://github.com/Evanm-Whogi" className="hover:text-primary focus-visible:outline-2 focus-visible:outline-accent">
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
