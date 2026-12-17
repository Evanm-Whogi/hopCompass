import type { Health } from "@/lib/discover";

const colors = { online: "#22c55e", degraded: "#eab308", offline: "#ef4444" };

// Public SVG status badge for embedding on other sites: "<label> | <health> · <uptime>%". Text is ASCII from our own data.
export function badgeResponse(label: string, health: Health, uptime30d: number | null) {
  const message = uptime30d === null ? (health ?? "not checked") : `${health ?? "not checked"} · ${uptime30d.toFixed(1)}%`;
  // shortcut: ~6.5px per character at 11px Verdana, fine for these short ASCII strings.
  const left = Math.round(label.length * 6.5 + 12),
    right = Math.round(message.length * 6.5 + 12);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${left + right}" height="20" role="img" aria-label="${label}: ${message}"><title>${label}: ${message}</title>
<clipPath id="r"><rect width="${left + right}" height="20" rx="3"/></clipPath><g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${right}" height="20" fill="${health ? colors[health] : "#9ca3af"}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="${left / 2}" y="14">${label}</text><text x="${left + right / 2}" y="14">${message}</text></g></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
