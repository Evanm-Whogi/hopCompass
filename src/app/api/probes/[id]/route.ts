import { getProbe } from "@/lib/atlas/queries";
import { parseId } from "@/lib/id";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const probeId = parseId(id);
  const probe = probeId === null ? undefined : await getProbe(probeId);
  if (!probe) return Response.json({ error: "Unknown probe" }, { status: 404 });
  return Response.json(probe);
}
