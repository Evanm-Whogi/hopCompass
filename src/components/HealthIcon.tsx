import type { Health } from "@/lib/discover";

const color = { online: "text-green-500", degraded: "text-yellow-500", offline: "text-red-500" };

// Each state has its own shape (check, warning triangle, cross, dash) so health reads without relying on color.
// Decorative: always pair it with a text label.
export default function HealthIcon({ health, className = "size-3.5" }: { health: Health; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={`shrink-0 ${health ? color[health] : "text-muted"} ${className}`}>
      {health === "online" ? (
        <>
          <circle cx="8" cy="8" r="7.5" fill="currentColor" />
          <path d="m4.6 8.3 2.3 2.3 4.6-4.8" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : health === "degraded" ? (
        <>
          <path d="M8 .8 15.6 14.6H.4Z" fill="currentColor" />
          <path d="M8 5.8v3.8m0 2.3v.1" stroke="#18181b" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : health === "offline" ? (
        <>
          <rect x=".5" y=".5" width="15" height="15" rx="3.5" fill="currentColor" />
          <path d="m5 5 6 6m0-6-6 6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M5 8h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
