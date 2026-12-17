"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ranges, regions, type Range, type Region } from "@/lib/insights";

const focus = "focus-visible:outline-2 focus-visible:outline-accent";
const query = (region: Region | null, range: Range) => `?${new URLSearchParams({ ...(region && { region }), range })}`;

// The page is rendered on the server per filter, so the choice is shown at once and the content
// fades (data-pending, styled by the page) until the new render arrives; scroll position is kept.
export default function InsightFilters({ region, range }: { region: Region | null; range: Range }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic({ region, range });
  const go = (next: { region: Region | null; range: Range }) =>
    startTransition(() => {
      setShown(next);
      router.push(`/insights${query(next.region, next.range)}`, { scroll: false });
    });

  return (
    <nav aria-label="Insights filters" data-pending={pending || undefined} className="flex flex-wrap items-center gap-3">
      <label className="relative block">
        <span className="sr-only">Region</span>
        <select
          value={shown.region ?? ""}
          onChange={(event) => go({ ...shown, region: (event.target.value || null) as Region | null })}
          className="h-10 w-44 appearance-none rounded-lg border border-borders bg-foreground pl-3 pr-9 text-sm text-primary outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20"
        >
          <option value="">All regions</option>
          {Object.entries(regions).map(([key, { label }]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <svg className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m5 7 5 5 5-5" />
        </svg>
      </label>
      <div role="group" aria-label="Time range" className="flex h-10 items-center gap-1 rounded-lg border border-borders bg-foreground p-1">
        {(Object.keys(ranges) as Range[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === shown.range}
            onClick={() => key !== shown.range && go({ ...shown, range: key })}
            className={`flex h-full items-center rounded-md px-3 text-sm tabular-nums transition-colors ${focus} ${key === shown.range ? "bg-accent text-white" : "text-muted hover:text-primary"}`}
          >
            {key}
          </button>
        ))}
      </div>
      <a
        href={`/insights/export${query(shown.region, shown.range)}`}
        download
        className={`flex h-10 items-center rounded-lg border border-borders bg-foreground px-4 text-sm text-primary transition-colors hover:border-accent ${focus}`}
      >
        Export CSV
      </a>
    </nav>
  );
}
