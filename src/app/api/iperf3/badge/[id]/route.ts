import { badgeResponse } from "@/lib/badge";
import { getIperf3Server } from "@/lib/iperf3/queries";
import { parseId } from "@/lib/id";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  const server = id === null ? undefined : await getIperf3Server(id);
  if (!server) return new Response("Unknown iperf3 server", { status: 404 });
  return badgeResponse(`iperf3 #${server.id}`, server.health, server.uptime30d);
}
