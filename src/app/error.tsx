"use client";

import { useEffect } from "react";
import StatusPage, { button } from "@/components/StatusPage";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <StatusPage
      code="500"
      label="Probe failed"
      title={
        <>
          Something went <span className="text-accent">offline.</span>
        </>
      }

      note="This page hit an unexpected error while loading. It's usually temporary, so try again in a moment."
      log={[["$", "probe explorer --route"], ["✓", "connect: ok"], ["✗", "render: unexpected error"], ...(digest ? [["#", `digest ${digest}`] as [string, string]] : [])]}
    >
      <button type="button" onClick={retry} className={`${button} bg-accent text-white`}>
        Try again
      </button>
    </StatusPage>
  );
}
