"use client";

import { useState } from "react";
import { Icon } from "@iconify/react";
import sun from "@iconify-icons/lucide/sun";
import moon from "@iconify-icons/lucide/moon";

export default function ThemeToggle({ initialTheme }: { initialTheme: "dark" | "light" }) {
  const [theme, setTheme] = useState(initialTheme);
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  const toggleTheme = () => {
    const root = document.documentElement;
    const next = theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    setTheme(next);
    try {
      document.cookie = `theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    } catch {
      return;
    }
  };

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggleTheme}
      className="inline-flex size-9 items-center justify-center rounded-lg border border-borders bg-background text-primary transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
    >
      <Icon icon={theme === "dark" ? sun : moon} ssr className="size-5" aria-hidden="true" />
    </button>
  );
}
