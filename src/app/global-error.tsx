"use client";

import "@/styles/globals.css";
import { useEffect } from "react";
import StatusPage, { button } from "@/components/StatusPage";
import { SITE_NAME } from "@/lib/site";

// Replaces the root layout when that layout itself fails, so it brings its own document, styles and title.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <html lang="en" data-theme="dark">
      <body className="bg-background text-primary min-h-screen">
        <title>{`Something went wrong - ${SITE_NAME}`}</title>
        <meta name="robots" content="noindex" />
        <StatusPage
          code="500"
          label="Probe failed"
          title={
            <>
              Something went <span className="text-accent">offline.</span>
            </>
          }
          note="The site hit an unexpected error while loading. It's usually temporary, so try again in a moment."
          log={[
            ["$", "probe explorer --route"],
            ["✗", "layout: unexpected error"],
          ]}
        >
          <button type="button" onClick={retry} className={`${button} bg-accent text-white`}>
            Try again
          </button>
        </StatusPage>
      </body>
    </html>
  );
}
