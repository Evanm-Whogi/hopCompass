import type { ReactNode } from "react";
import { formatNumber as n } from "@/lib/format";

// One row per item: rank, label, bar, count (and optional detail), all inline.
export default function RankedList({ rows }: { rows: { label: ReactNode; value: number; detail?: string }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (!rows.length) return <p className="text-sm text-muted">No data yet.</p>;

  return (
    <ol className="space-y-2.5">
      {rows.map((row, index) => (
        <li key={index} className="grid grid-cols-[1.5rem_minmax(0,11rem)_minmax(2rem,1fr)_auto] items-center gap-3 text-sm">
          <span className="tabular-nums text-muted">{index + 1}.</span>
          <span className="truncate">{row.label}</span>
          <div className="h-1.5 rounded-full bg-background">
            <div className="h-full rounded-full bg-accent" style={{ width: `${(100 * row.value) / max}%` }} />
          </div>
          <span className="text-right tabular-nums">
            {n(row.value)}
            {row.detail && <span className="ml-2 text-xs text-muted">{row.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
