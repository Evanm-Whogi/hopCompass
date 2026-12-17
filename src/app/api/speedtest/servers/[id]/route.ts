import { getServer } from "@/lib/speedtest/queries";
import { parseId } from "@/lib/id";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const serverId = parseId(id);
  if (serverId === null) return Response.json({ error: "Unknown server" }, { status: 404 });
  const server = await getServer(serverId);
  if (!server) return Response.json({ error: "Unknown server" }, { status: 404 });
  // Public fields only (documented on /api-docs); the Footer reads city and country.
  const {
    id: serverId_,
    sponsor,
    city,
    country,
    countryCode,
    host,
    health,
    ipv4,
    ipv6,
    tls,
    ipv4Address,
    ipv6Address,
    asn,
    asnName,
    uptime30d,
    latitude,
    longitude,
    firstSeenAt,
    lastCheckedAt,
  } = server;
  return Response.json({
    id: serverId_,
    sponsor,
    city,
    country,
    countryCode,
    host,
    health,
    ipv4,
    ipv6,
    tls,
    ipv4Address,
    ipv6Address,
    asn,
    asnName,
    uptime30d,
    latitude,
    longitude,
    firstSeenAt,
    lastCheckedAt,
  });
}
