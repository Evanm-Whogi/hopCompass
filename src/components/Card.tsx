import type { ReactNode } from "react";

export default function Card({ header, children, footer, className = "" }: { header?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-borders bg-foreground ${className}`}>
      {header && <div className="border-b border-borders px-5 py-4">{header}</div>}
      <div className="p-5">{children}</div>
      {footer && <div className="border-t border-borders px-5 py-4">{footer}</div>}
    </section>
  );
}

export function CardHeading({ title, note }: { title: string; note?: string }) {
  return (
    <>
      <h2 className="text-lg font-semibold">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </>
  );
}
