import { NextResponse, type NextRequest } from "next/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { atlasProbes, iperf3Servers } from "@/db/schema";
import { parseId } from "@/lib/id";
import { clientIp, createLimiter } from "@/lib/rateLimit";

const limit = createLimiter();

// Gone Atlas probes and retired iperf3 servers keep their page (the history is still useful) but answer 410, so search engines drop them.
// Pages can't set a status themselves, hence here.
async function isGone(pathname: string) {
  const [, service, raw] = pathname.split("/");
  const id = parseId(raw);
  if (id === null) return false;
  const [row] =
    service === "probes"
      ? await db
          .select({ id: atlasProbes.id })
          .from(atlasProbes)
          .where(and(eq(atlasProbes.id, id), eq(atlasProbes.status, "gone")))
      : await db
          .select({ id: iperf3Servers.id })
          .from(iperf3Servers)
          .where(and(eq(iperf3Servers.id, id), isNotNull(iperf3Servers.retiredAt)));
  return Boolean(row);
}

// Rate-limits the public endpoints per client IP and lets other sites read the GET ones (CORS).
// /api/internal/* (the scheduler's routes) is never matched: it uses the bearer token instead.
// The deprecated /api/servers and /api/badge paths are rewritten after this runs, so they are matched under their old names.
export async function proxy(request: NextRequest) {
  if (/^\/(probes|iperf3)\/[^/]+$/.test(request.nextUrl.pathname)) {
    return (await isGone(request.nextUrl.pathname)) ? NextResponse.rewrite(request.nextUrl, { status: 410 }) : NextResponse.next();
  }

  const result = limit(clientIp(request.headers.get("x-forwarded-for")));
  const headers = {
    "RateLimit-Limit": String(result.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(result.resetSeconds),
    ...(request.method === "GET" && { "Access-Control-Allow-Origin": "*" }),
  };

  if (!result.allowed) {
    return NextResponse.json({ error: "Too many requests", retryAfterSeconds: result.resetSeconds }, { status: 429, headers: { ...headers, "Retry-After": String(result.resetSeconds) } });
  }

  const response = NextResponse.next();
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: [
    "/api/directory",
    "/api/speedtest/:path*",
    "/api/iperf3/:path*",
    "/api/probes",
    "/api/probes/:path*",
    "/api/trace",
    "/api/trace/:id",
    "/api/servers",
    "/api/servers/:id",
    "/api/badge/:id",
    "/api/status",
    "/api/searches",
    "/feed",
    "/insights/export",
    "/probes/:id",
    "/iperf3/:id",
  ],
};
