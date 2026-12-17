import "server-only";
import { requireEnv } from "@/lib/env";

// All RIPE Atlas API calls go through here: one base URL, a generic client name, and a timeout.
export async function atlasFetch(path: string, init: RequestInit = {}) {
  const url = new URL(path.replace(/^\//, ""), requireEnv("ATLAS_API_URL").replace(/\/?$/, "/"));
  return fetch(url, { cache: "no-store", ...init, headers: { accept: "application/json", "user-agent": "network-directory/1.0", ...init.headers }, signal: init.signal ?? AbortSignal.timeout(30000) });
}
