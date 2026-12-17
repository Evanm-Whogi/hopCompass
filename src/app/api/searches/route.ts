import { sql } from "drizzle-orm";
import { db } from "@/db";
import { recentSearches } from "@/db/schema";
import { getServerPage } from "@/lib/speedtest/queries";

// Records a homepage or Discover map search for the recent-search pills and trending lookups. Only searches that match a server are kept,
// so arbitrary text never ends up on the public homepage.
// JSON only, like /api/trace: a JSON POST needs a CORS preflight, so other sites can't write here.
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON" }, { status: 415 });
  const body = await request.json().catch(() => null);
  const query = typeof body?.search === "string" ? body.search.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 60) : "";
  if (query.length < 2) return Response.json({ error: "Search too short" }, { status: 400 });
  try {
    const { total } = await getServerPage({ search: query });
    if (!total) return Response.json({ recorded: false });
    const lastSearchedAt = new Date();
    // shortcut: no rate limit or pruning; the match check keeps it to real terms. Prune old rows if the table grows large.
    await db
      .insert(recentSearches)
      .values({ query, lastSearchedAt })
      .onConflictDoUpdate({ target: recentSearches.query, set: { lastSearchedAt, searchCount: sql`${recentSearches.searchCount} + 1` } });
    return Response.json({ recorded: true });
  } catch {
    return Response.json({ error: "Searches are unavailable" }, { status: 503 });
  }
}
