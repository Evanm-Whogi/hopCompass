import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { nextWeeklySync, weeklySyncDue } from "./schedule.mjs";

config({ quiet: true });

const minute = 60_000;

async function post(path, timeout) {
  const response = await fetch(new URL(path, process.env.SCHEDULER_BASE_URL), {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.INTERNAL_API_KEY}` },
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const untilWeeklySync = () => nextWeeklySync(new Date()).getTime() - Date.now();

// A restart skips the speedtest import (and the 15k-host iperf3 scan after it) when this week's already ran.
// If the app can't say (not up yet, error), import anyway: an extra import is safe, a missed week is not.
async function firstSpeedtestSync() {
  try {
    const response = await fetch(new URL("/api/status", process.env.SCHEDULER_BASE_URL), { signal: AbortSignal.timeout(30_000) });

    if (!response.ok) return 0;
    const { lastImportAt } = await response.json();
    return weeklySyncDue(lastImportAt, new Date()) ? 0 : untilWeeklySync();
  } catch {
    return 0;
  }
}

const untilNextMinute = () => Math.max(1000, minute - (Date.now() % minute));

// Runs one job forever: POST, log, then wait for whatever `next` says (it is told whether the run succeeded).
// `firstDelay` (optional) is how long to wait before the first run.
async function loop(label, path, timeout, next, after, firstDelay) {
  const delay = (await firstDelay?.()) ?? 0;
  if (delay > 0) {
    console.info(`${label}: next run ${new Date(Date.now() + delay).toISOString()}`);
    await sleep(delay);
  }

  for (;;) {
    let ok = false;
    try {
      console.info(`${label} completed`, await post(path, timeout));
      ok = true;
      await after?.();
    } catch (error) {
      console.error(`${label} failed`, error);
    }

    await sleep(next(ok));
  }
}

export async function startScheduler() {
  if (!process.env.INTERNAL_API_KEY) throw new Error("INTERNAL_API_KEY is required for the scheduler");
  if (!process.env.SCHEDULER_BASE_URL) throw new Error("SCHEDULER_BASE_URL is required for the scheduler");
  // Each service runs on its own timers, so a slow import or scan never delays health checks.
  await Promise.all([
    // Weekly import (at startup only if this week's was missed), retried every minute on failure; the iperf3 scan of speedtest hosts follows a successful import.
    loop(
      "Speedtest sync",
      "/api/internal/speedtest/sync",
      10 * minute,
      (ok) => (ok ? untilWeeklySync() : minute),
      () =>
        post("/api/internal/iperf3/scan", 60 * minute).then(
          (result) => console.info("iperf3 speedtest-host scan completed", result),
          (error) => console.error("iperf3 speedtest-host scan failed", error),
        ),
      firstSpeedtestSync,
    ),
    loop("Speedtest monitoring", "/api/internal/speedtest/monitor", 2 * minute, untilNextMinute),
    // The iperf3 list is a third-party file: daily, and every 15 minutes after a failure.
    loop("iperf3 list sync", "/api/internal/iperf3/sync", 5 * minute, (ok) => (ok ? 24 * 60 * minute : 15 * minute)),
    loop("iperf3 monitoring", "/api/internal/iperf3/monitor", 2 * minute, untilNextMinute),
    // Atlas has no "changed since" filter, so each sync walks all ~17k active probes (~34 requests): hourly keeps that polite.
    loop("Atlas probe sync", "/api/internal/atlas/sync", 10 * minute, (ok) => (ok ? 60 * minute : 15 * minute)),
  ]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startScheduler().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
