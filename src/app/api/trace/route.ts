import { cookies } from "next/headers";
import { isVisitorId, startTrace, VISITOR_COOKIE } from "@/lib/atlas/measure";
import { parseTraceRequest } from "@/lib/atlas/trace";
import { clientIp } from "@/lib/rateLimit";

// Starts a traceroute. JSON only: a JSON POST needs a CORS preflight, which this site never grants, so other sites can't spend its credits.
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON" }, { status: 415 });
  const text = await request.text();
  if (text.length > 2000) return Response.json({ error: "Request too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseTraceRequest(body);
  if ("error" in parsed) return Response.json(parsed, { status: 400 });
  try {
    // A random id per browser, only so /trace can list this browser's own runs; it identifies nothing else.
    const jar = await cookies();
    const visitorId = jar.get(VISITOR_COOKIE)?.value;
    const id = isVisitorId(visitorId) ? visitorId : crypto.randomUUID();
    jar.set(VISITOR_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 86400 });

    const result = await startTrace(parsed.request, clientIp(request.headers.get("x-forwarded-for")), id);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ ...result, url: `/trace/${result.id}` }, { status: result.reused ? 200 : 201 });
  } catch (error) {
    console.error("Starting a traceroute failed", error);
    return Response.json({ error: "Couldn't reach RIPE Atlas. Try again in a minute." }, { status: 502 });
  }
}
