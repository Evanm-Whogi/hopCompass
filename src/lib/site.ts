import type { Metadata } from "next";

// Site branding in one place.
export const SITE_NAME = "HopCompass";
export const SITE_SLOGAN = "Discover, monitor, and explore network test endpoints worldwide.";

type Params = Record<string, string | string[] | undefined>;

// Paged lists: page N is its own canonical (page 1 is the bare path), and searched or filtered views are kept out of the index but still crawled for their links.
export function listMetadata(path: string, params: Params, filters: string[]): Metadata {
  if (filters.some((name) => params[name])) return { alternates: { canonical: path }, robots: { index: false, follow: true } };
  const page = Math.trunc(Number(params.page)) || 1;
  return { alternates: { canonical: page > 1 ? `${path}?page=${page}` : path } };
}
