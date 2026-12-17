import { SITE_NAME } from "@/lib/site";

const escape = (text: string) => text.replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);

export type FeedEntry = { id: string; title: string; link: string; updated: Date; summary: string };

// Minimal Atom 1.0 document. `updated` is the newest entry, or `fallback` when there are none.
export function toAtom({ id, title, link, self, fallback, entries }: { id: string; title: string; link: string; self: string; fallback: Date; entries: FeedEntry[] }) {
  const updated = (entries[0]?.updated ?? fallback).toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escape(id)}</id>
  <title>${escape(title)}</title>
  <link rel="alternate" href="${escape(link)}"/>
  <link rel="self" href="${escape(self)}"/>
  <updated>${updated}</updated>
  <author><name>${escape(SITE_NAME)}</name></author>
${entries
  .map(
    (entry) => `  <entry>
    <id>${escape(entry.id)}</id>
    <title>${escape(entry.title)}</title>
    <link rel="alternate" href="${escape(entry.link)}"/>
    <updated>${entry.updated.toISOString()}</updated>
    <summary>${escape(entry.summary)}</summary>
  </entry>`,
  )
  .join("\n")}
</feed>
`;
}
