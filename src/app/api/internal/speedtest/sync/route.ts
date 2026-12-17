import { requireEnv } from "@/lib/env";
import { internalJob } from "@/lib/internal";
import { syncServers } from "@/lib/speedtest/sync";

export const maxDuration = 3600;

export const POST = internalJob("Speedtest sync", async () => {
  const response = await fetch(new URL("/finder.json", requireEnv("SPEEDTEST_SOURCE_URL")), { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });

  if (!response.ok) throw new Error(`Finder feed returned ${response.status}`);
  return syncServers(await response.json());
});
