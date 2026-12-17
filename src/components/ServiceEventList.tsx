import Link from "next/link";
import HealthIcon from "@/components/HealthIcon";
import { healthLabel, serverHref, serviceLabel } from "@/lib/discover";
import type { ServiceEvent } from "@/lib/overview";

const date = (value: Date) => value.toISOString().slice(0, 16).replace("T", " ") + " UTC";

// Status changes across services, newest first (Home and Insights).
export default function ServiceEventList({ events, empty }: { events: ServiceEvent[]; empty: string }) {
  if (!events.length) return <p className="text-sm text-muted">{empty}</p>;

  return (
    <ul className="space-y-3 text-sm">
      {events.map((row) => (
        <li key={`${row.service}-${row.eventId}`} className="flex items-start gap-2">
          <HealthIcon health={row.health} className="mt-0.5 size-3.5" />
          <div className="min-w-0">
            <Link href={serverHref(row)} className="block truncate hover:underline">
              {row.name} <span className="text-muted">· {row.place}</span>
            </Link>
            <p className="text-xs text-muted">
              {serviceLabel[row.service]} · {row.health ? healthLabel[row.health] : "Unknown"} · {date(row.occurredAt)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
