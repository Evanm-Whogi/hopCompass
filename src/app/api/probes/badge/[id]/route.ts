import { getProbe, getProbeDailyHealth } from "@/lib/atlas/queries";
import { badgeResponse } from "@/lib/badge";
import { parseId } from "@/lib/id";

// Uptime is connected time over 30 days, from the status changes Atlas reports.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  const probe = id === null ? undefined : await getProbe(id);
  if (!probe) return new Response("Unknown probe", { status: 404 });
  return badgeResponse(`atlas probe #${probe.id}`, probe.status === "gone" ? null : probe.health, (await getProbeDailyHealth(probe.id)).uptime30d);
}
