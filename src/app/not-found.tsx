import type { Metadata } from "next";
import StatusPage from "@/components/StatusPage";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      label="Host unreachable"
      title={
        <>
          This page <span className="text-accent">didn&apos;t answer.</span>
        </>
      }

      note="The server, probe, trace or page you're looking for isn't here. It may have dropped out of its source list, or the link is wrong."
      log={[
        ["$", "probe explorer --route"],
        ["✓", "dns resolved"],
        ["✗", "connect: no route to page"],
        ["✗", "health: unreachable (404)"],
      ]}
    />
  );
}
