import type { ReactNode } from "react";
import Link from "next/link";

const focus = "focus-visible:outline-2 focus-visible:outline-accent";
export const button = `inline-flex h-11 items-center rounded-lg px-4 text-sm font-medium transition-opacity hover:opacity-90 ${focus}`;

// Shared shell for not-found and error: styled like a failed probe from the monitor.
export default function StatusPage({ code, label, title, note, log, children }: { code: string; label: string; title: ReactNode; note: string; log: [string, string][]; children?: ReactNode }) {
  return (
    <section className="container mx-auto grid items-center gap-10 py-16 md:py-24 lg:grid-cols-2">
      <div>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
          <span className="anim-flashing size-2 rounded-full bg-red-500" aria-hidden="true" />
          {code} · {label}
        </p>
        <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">{title}</h1>
        <p className="mt-5 max-w-xl text-base text-muted md:text-lg">{note}</p>
        <div className="mt-7 flex flex-wrap gap-3">
          {children}
          <Link href="/" className={`${button} border border-borders bg-foreground text-primary hover:border-accent`}>
            Back to home
          </Link>
          <Link href="/discover" className={`${button} border border-borders bg-foreground text-primary hover:border-accent`}>
            Open the map
          </Link>
        </div>
      </div>
      <pre aria-label="Probe log" className="overflow-x-auto rounded-xl border border-borders bg-foreground p-5 font-mono text-sm leading-7">
        {log.map(([prefix, line], i) => (
          <div key={i}>
            <span className={prefix === "✗" ? "text-red-500" : prefix === "✓" ? "text-green-500" : "text-muted"}>{prefix}</span> {line}
          </div>
        ))}
      </pre>
    </section>
  );
}
