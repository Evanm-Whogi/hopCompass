import { refreshMeasurement, traceView } from "@/lib/atlas/measure";
import { parseId } from "@/lib/id";

// A run and its results so far; polled by the trace page until `completed`. Finished runs never change.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const traceId = parseId(id);
  const row = traceId === null ? undefined : await refreshMeasurement(traceId);
  if (!row) return Response.json({ error: "Unknown trace" }, { status: 404 });
  const view = await traceView(row);
  return Response.json(view, { headers: { "Cache-Control": view.completed ? "public, max-age=86400" : "no-store" } });
}
