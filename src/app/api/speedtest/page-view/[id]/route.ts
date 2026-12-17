import { db } from "@/db";
import { speedtestPageViews } from "@/db/schema";
import { getServer } from "@/lib/speedtest/queries";
import { sql } from "drizzle-orm";
import { parseId } from "@/lib/id";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const serverId = parseId(id);
  if (serverId === null) return Response.json({ error: "Unknown server" }, { status: 404 });

  try {
    const server = await getServer(serverId);
    if (!server) return Response.json({ error: "Unknown server" }, { status: 404 });
    const lastViewedAt = new Date();
    const [view] = await db
      .insert(speedtestPageViews)
      .values({ serverId: server.id, lastViewedAt, viewCount: 1 })
      .onConflictDoUpdate({ target: speedtestPageViews.serverId, set: { lastViewedAt, viewCount: sql`${speedtestPageViews.viewCount} + 1` } })
      .returning({ viewCount: speedtestPageViews.viewCount });
    return Response.json({ viewCount: view.viewCount });
  } catch {
    return Response.json({ error: "Page views are unavailable" }, { status: 503 });
  }
}
