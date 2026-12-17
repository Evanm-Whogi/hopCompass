// Per-IP fixed-window rate limiting for the public API (applied in src/proxy.ts).
export const RATE_LIMIT = 120; // requests per window per IP; the site's own pages use these endpoints too
export const RATE_WINDOW_MS = 60_000;

// The site runs behind one reverse proxy/CDN, which appends the real client address as the LAST
// X-Forwarded-For entry; earlier entries are whatever the client sent and can be faked.
// Without a proxy (local dev), Next fills the header with the socket address, so this still works.
// Requires the app port to be reachable only through the proxy, or clients can set the header themselves.
export function clientIp(forwardedFor: string | null) {
  return forwardedFor?.split(",").at(-1)?.trim() || "unknown";
}

type Window = { count: number; resetAt: number };

// shortcut: in-memory per instance, so limits reset on restart and aren't shared between instances; use Redis/Postgres if you scale out.
export function createLimiter(limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS) {
  const windows = new Map<string, Window>();
  return (key: string, now = Date.now()) => {
    if (windows.size > 10_000) for (const [other, window] of windows) if (window.resetAt <= now) windows.delete(other);
    let window = windows.get(key);
    if (!window || window.resetAt <= now) windows.set(key, (window = { count: 0, resetAt: now + windowMs }));
    window.count++;
    return { allowed: window.count <= limit, limit, remaining: Math.max(0, limit - window.count), resetSeconds: Math.ceil((window.resetAt - now) / 1000) };
  };
}
