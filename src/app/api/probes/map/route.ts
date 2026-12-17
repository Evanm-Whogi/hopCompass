import { getProbeMapPoints } from "@/lib/atlas/queries";

// Discover's Atlas probes layer. Probes sync hourly, so browsers and proxies may reuse this for 5 minutes.
export async function GET() {
  return Response.json({ probes: await getProbeMapPoints() }, { headers: { "Cache-Control": "public, max-age=300" } });
}
