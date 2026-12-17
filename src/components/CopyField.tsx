"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import copyIcon from "@iconify-icons/lucide/copy";

export default function CopyField({ value, label, host = false }: { value: string; label: string; host?: boolean }) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`${label} copied`);
    } catch {
      setMessage(`Could not copy ${label}`);
    }
  }

  return (
    <span className={`flex min-w-0 max-w-full overflow-hidden rounded ${host ? "w-fit border border-borders bg-background" : "bg-background"}`}>
      <code className={`min-w-0 flex-1 overflow-x-auto whitespace-nowrap ${host ? "px-4 py-3 text-sm" : "p-2 text-xs"}`}>{value}</code>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label}`}
        title={`Copy ${label}`}
        className={`shrink-0 border-l border-borders text-accent hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent ${host ? "px-3" : "px-2"}`}
      >
        <Icon icon={copyIcon} ssr className="size-4" aria-hidden="true" />
      </button>
      <span role="status" className="sr-only">
        {message}
      </span>
    </span>
  );
}
