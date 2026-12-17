import { db } from "@/db";
import { speedtestPageViews } from "@/db/schema";
import { getServer } from "@/lib/speedtest/queries";
import { eq, sql } from "drizzle-orm";
import { parseId } from "@/lib/id";
import { clientIp, createLimiter } from "@/lib/rateLimit";

// One counted view per IP per server per 30 minutes, so reloads and scripts can't inflate the count.
const recentView = createLimiter(1, 30 * 60_000);

// JSON only: a JSON POST needs a CORS preflight, which this site never grants, so other sites can't trigger views.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON" }, { status: 415 });
  const { id } = await params;
  const serverId = parseId(id);
  if (serverId === null) return Response.json({ error: "Unknown server" }, { status: 404 });

  try {
    const server = await getServer(serverId);
    if (!server) return Response.json({ error: "Unknown server" }, { status: 404 });
    if (!recentView(`${clientIp(request.headers.get("x-forwarded-for"))}:${server.id}`).allowed) {
      const [view] = await db.select({ viewCount: speedtestPageViews.viewCount }).from(speedtestPageViews).where(eq(speedtestPageViews.serverId, server.id));
      return Response.json({ viewCount: view?.viewCount ?? 0 });
    }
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
