import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

// Guard for /api/internal/*, which only the scheduler calls. Returns the error response to send, or null when allowed.
export function requireInternal(request: Request) {
  const key = process.env.INTERNAL_API_KEY;
  // Hashing first gives equal-length buffers, so the comparison is constant-time whatever was sent.
  if (!key || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${key}`))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!process.env.DATABASE_URL) return Response.json({ error: "Database is not configured" }, { status: 503 });
  return null;
}

// The POST handler of every internal job route: auth, run, JSON result, or a logged 502 naming the job.
export function internalJob(label: string, run: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    const denied = requireInternal(request);
    if (denied) return denied;
    try {
      return Response.json(await run(request));
    } catch (error) {
      console.error(`${label} failed`, error);
      return Response.json({ error: `${label} failed` }, { status: 502 });
    }
  };
}
