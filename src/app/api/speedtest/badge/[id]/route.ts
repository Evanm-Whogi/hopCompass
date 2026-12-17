import { badgeResponse } from "@/lib/badge";
import { getServer } from "@/lib/speedtest/queries";
import { parseId } from "@/lib/id";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  const server = id === null ? undefined : await getServer(id);
  if (!server) return new Response("Unknown server", { status: 404 });
  return badgeResponse(`speedtest #${server.id}`, server.health, server.uptime30d);
}
