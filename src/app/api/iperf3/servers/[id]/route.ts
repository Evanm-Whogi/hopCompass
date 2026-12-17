import { getIperf3Server } from "@/lib/iperf3/queries";
import { parseId } from "@/lib/id";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const serverId = parseId(id);
  const server = serverId === null ? undefined : await getIperf3Server(serverId);
  if (!server) return Response.json({ error: "Unknown iperf3 server" }, { status: 404 });
  return Response.json(server);
}
