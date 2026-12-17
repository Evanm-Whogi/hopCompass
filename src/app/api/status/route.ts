import { nextWeeklySync } from "@/lib/schedule.mjs";
import { getFreshness } from "@/lib/speedtest/queries";

export async function GET() {
  const { lastCheckAt, lastImportAt } = await getFreshness();
  const now = new Date();
  // `now` is the server's clock: freshness is measured against it, not the visitor's (which may be minutes off).
  return Response.json({ lastCheckAt, lastImportAt, nextImportAt: nextWeeklySync(now), now });
}
