"use client";

import { useId, useState, type KeyboardEvent } from "react";
import CopyField from "@/components/CopyField";

export type CommandTab = { label: string; description: string; commands: { label?: string; value: string }[] };

export default function CommandTabs({ tabs }: { tabs: CommandTab[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  // WAI-ARIA tabs pattern: arrow keys move between tabs.
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (active + step + tabs.length) % tabs.length;
    setActive(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  const tab = tabs[active];

  return (
    <div>
      <div role="tablist" aria-label="Command tools" className="flex flex-wrap gap-1 border-b border-borders" onKeyDown={onKeyDown}>
        {tabs.map((item, index) => (
          <button
            key={item.label}
            id={`${id}-tab-${index}`}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls={`${id}-panel`}
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent ${index === active ? "border-accent text-accent" : "border-transparent text-muted hover:text-inherit"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} className="pt-4">
        <p className="mb-3 text-sm text-muted">{tab.description}</p>
        <div className="space-y-3">
          {tab.commands.map((command) => (
            <div key={command.value} className="min-w-0">
              {command.label && <p className="mb-1 text-xs text-muted">{command.label}</p>}
              <CopyField value={command.value} label={`${command.label ?? tab.label} command`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
