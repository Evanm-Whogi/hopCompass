// Inline lucide "rss" SVG: @iconify/react is client-only and these links render in server components.
export default function FeedLink({ href, label, title = "Atom feed" }: { href: string; label: string; title?: string }) {
  return (
    <a href={href} title={title} className="inline-flex items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent/20">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
        <circle cx="5" cy="19" r="1" />
      </svg>
      {label}
    </a>
  );
}
