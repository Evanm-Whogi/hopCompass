// Start (UTC midnight) of the 30-day window that ends today: every daily-bar and uptime figure uses it.
export const windowStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));

export function summarizeDailyChecks(checks: { occurredAt: Date; success: boolean }[], today = new Date()) {
  const start = windowStart(today).getTime();
  const daily = Array.from({ length: 30 }, (_, index) => ({ date: new Date(start + index * 86400000).toISOString().slice(0, 10), passed: 0, total: 0 }));

  const byDate = new Map(daily.map((day) => [day.date, day]));
  for (const check of checks) {
    const day = byDate.get(check.occurredAt.toISOString().slice(0, 10));
    if (day) {
      day.total++;
      if (check.success) day.passed++;
    }
  }

  return daily.map((day) => ({
    ...day,
    status: (day.total === 0 ? null : day.passed === 0 ? "offline" : day.passed === day.total ? "online" : "degraded") as "online" | "degraded" | "offline" | null,
  }));
}

// Nearest-rank percentile, rounded to 0.1 ms.
function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] * 10) / 10;
}

const latencyWindows = [
  ["24 hours", 1],
  ["7 days", 7],
  ["30 days", 30],
] as const;

// Jitter is the mean absolute difference between consecutive successful TCP connect times (RFC 3550 style, unsmoothed).
export function summarizeChecks(checks: { occurredAt: Date; success: boolean; latencyMs: number | null }[], now = new Date()) {
  const ordered = [...checks].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const passed = ordered.filter((check) => check.success);
  const latencies = passed.flatMap((check) => check.latencyMs ?? []);
  const jitter = latencies.length < 2 ? null : Math.round((latencies.slice(1).reduce((sum, ms, index) => sum + Math.abs(ms - latencies[index]), 0) / (latencies.length - 1)) * 10) / 10;
  const windows = latencyWindows.map(([label, days]) => {
    const samples = passed.filter((check) => check.occurredAt.getTime() >= now.getTime() - days * 86400000).flatMap((check) => check.latencyMs ?? []);
    return { label, samples: samples.length, p50: percentile(samples, 50), p95: percentile(samples, 95) };
  });

  return { passed: passed.length, total: ordered.length, jitter, lastSeen: passed.at(-1)?.occurredAt ?? null, windows };
}

// The same 30 UTC-day bars from a ledger of state changes instead of checks (used where an outside service reports health, like
// RIPE Atlas probes). `events` must include the last change before the window, so the state at its start is known.
// A day is online if online the whole known part of it, offline if never online, degraded if both; null if the state is unknown all day.
// uptime30d is online time over known time in the window, as a percentage with one decimal.
export function summarizeDailyIntervals(events: { occurredAt: Date; health: "online" | "degraded" | "offline" | null }[], now = new Date()) {
  const start = windowStart(now).getTime();
  const ordered = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  // Intervals of known state, clipped to [start, now].
  const intervals = ordered.flatMap((event, index) => {
    const from = Math.max(event.occurredAt.getTime(), start);
    const to = Math.min(ordered[index + 1]?.occurredAt.getTime() ?? now.getTime(), now.getTime());
    return event.health && to > from ? [{ from, to, online: event.health === "online" }] : [];
  });

  const days = Array.from({ length: 30 }, (_, index) => {
    const dayStart = start + index * 86400000,
      dayEnd = dayStart + 86400000;
    let online = 0,
      known = 0;
    for (const interval of intervals) {
      const overlap = Math.min(interval.to, dayEnd) - Math.max(interval.from, dayStart);
      if (overlap <= 0) continue;
      known += overlap;
      if (interval.online) online += overlap;
    }

    const status = (known === 0 ? null : online === 0 ? "offline" : online === known ? "online" : "degraded") as "online" | "degraded" | "offline" | null;
    // passed/total stay 0: there are no individual checks to count, and the day bar labels skip "x of y" when total is 0.
    return { date: new Date(dayStart).toISOString().slice(0, 10), passed: 0, total: 0, status };
  });

  const known = intervals.reduce((sum, interval) => sum + interval.to - interval.from, 0);
  const online = intervals.reduce((sum, interval) => sum + (interval.online ? interval.to - interval.from : 0), 0);
  return { days, uptime30d: known ? Math.round((1000 * online) / known) / 10 : null };
}
