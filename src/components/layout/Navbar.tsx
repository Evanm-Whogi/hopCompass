"use client";

import { useEffect, useRef, useState } from "react";
import Form from "next/form";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@iconify/react";
import house from "@iconify-icons/lucide/house";
import map from "@iconify-icons/lucide/map";
import chartColumn from "@iconify-icons/lucide/chart-column";
import library from "@iconify-icons/lucide/library";
import chevronDown from "@iconify-icons/lucide/chevron-down";
import globe from "@iconify-icons/lucide/globe";
import network from "@iconify-icons/lucide/network";
import building from "@iconify-icons/lucide/building-2";
import gauge from "@iconify-icons/lucide/gauge";
import arrowDownUp from "@iconify-icons/lucide/arrow-down-up";
import radar from "@iconify-icons/lucide/radar";
import route from "@iconify-icons/lucide/route";
import search from "@iconify-icons/lucide/search";
import menu from "@iconify-icons/lucide/menu";
import close from "@iconify-icons/lucide/x";
import ThemeToggle from "@/components/ThemeToggle";
import star from "@iconify-icons/lucide/star";
import { useWatchlist } from "@/lib/useWatchlist";
import { SITE_NAME } from "@/lib/site";

const links = [
  { href: "/", label: "Home", icon: house },
  { href: "/discover", label: "Explore", icon: map },
  { href: "/trace", label: "Trace", icon: route },
  { href: "/browse", label: "Browse", icon: library },
  { href: "/insights", label: "Insights", icon: chartColumn },
];

// Pages under the Browse dropdown (each service's directory, then the cross-cutting lists); "/browse" itself only redirects to /countries.
// Explore (/discover) is the main way to find things; Browse is for full directories.
const browseItems = [
  { href: "/speedtest", label: "Speedtest servers", icon: gauge },
  { href: "/iperf3", label: "iperf3 servers", icon: arrowDownUp },
  { href: "/probes", label: "Atlas probes", icon: radar },
  { href: "/countries", label: "Countries", icon: globe },
  { href: "/networks", label: "Networks", icon: network },
  { href: "/sponsors", label: "Sponsors", icon: building },
];

const focus = "focus-visible:outline-2 focus-visible:outline-accent";

export default function Navbar({ initialTheme }: { initialTheme: "dark" | "light" }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const browseMenu = useRef<HTMLDivElement>(null);
  // Close the Browse dropdown on a click outside it or on Escape.
  useEffect(() => {
    if (!browseOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!browseMenu.current?.contains(event.target as Node)) setBrowseOpen(false);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBrowseOpen(false);
        browseMenu.current?.querySelector("button")?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [browseOpen]);

  const watched = useWatchlist().length;
  const router = useRouter();
  const navSearch = useRef<HTMLInputElement>(null);
  // "/" (outside text fields) or Ctrl/Cmd+K focuses the page's own search box if it has one, else the navbar's.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      const slash = event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey;
      if (!slash && !((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) return;
      event.preventDefault();
      const visible = (input: HTMLInputElement | null) => (input && input.offsetParent !== null ? input : null);
      const input = [...document.querySelectorAll<HTMLInputElement>("main [data-search-shortcut]")].find(visible) ?? visible(navSearch.current);
      if (!input) return router.push("/discover"); // small screens hide the navbar search
      input.focus();
      input.select();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  // Service directories and their detail pages (/speedtest/:id, /iperf3/:id, /probes/:id) belong to Browse, with the country, network and sponsor pages.
  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : href === "/discover"
        ? pathname.startsWith("/discover")
        : href === "/browse"
          ? /^\/(speedtest|iperf3|probes|countries|networks|sponsors|country|asn|sponsor)(\/|$)/.test(pathname)
          : pathname.startsWith(href);

  const itemClass = (active: boolean, mobile: boolean) =>
    `inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${focus} ${mobile ? "w-full" : ""} ${active ? "bg-background text-primary" : "text-muted hover:bg-background hover:text-primary"}`;
  const navLinks = (mobile: boolean) =>
    links.map(({ href, label, icon }) => {
      const active = isActive(href);
      if (href === "/browse" && !mobile)
        return (
          <div key={href} ref={browseMenu} className="relative">
            <button type="button" onClick={() => setBrowseOpen(!browseOpen)} aria-expanded={browseOpen} aria-controls="browse-menu" className={itemClass(active, false)}>
              <Icon icon={icon} ssr className="size-4" aria-hidden="true" />
              {label}
              <Icon icon={chevronDown} ssr className={`size-3.5 transition-transform ${browseOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {browseOpen && (
              <div id="browse-menu" className="absolute left-0 top-full mt-2 w-52 rounded-lg border border-borders bg-foreground p-1 shadow-lg">
                {browseItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setBrowseOpen(false)}
                    className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted transition-colors hover:bg-background hover:text-primary ${focus}`}
                  >
                    <Icon icon={item.icon} ssr className="size-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      const link = (
        <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={itemClass(active, mobile)}>
          <Icon icon={icon} ssr className="size-4" aria-hidden="true" />
          {label}
        </Link>
      );

      // Mobile lists the Browse pages indented under a plain heading instead of a dropdown.
      return href === "/browse"
        ? [
            <p key={href} className={`${itemClass(active, true)} pointer-events-none`}>
              <Icon icon={icon} ssr className="size-4" aria-hidden="true" />
              {label}
            </p>,
            ...browseItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={pathname === item.href ? "page" : undefined}
                className={`${itemClass(pathname === item.href, true)} pl-9`}
              >
                <Icon icon={item.icon} ssr className="size-4" aria-hidden="true" />
                {item.label}
              </Link>
            )),
          ]
        : link;
    });

  return (
    <header className="sticky top-0 z-50 border-b border-borders bg-foreground/85 backdrop-blur-md">
      <nav className="container mx-auto flex h-14 items-center gap-6" aria-label="Main navigation">
        <Link href="/" onClick={() => setOpen(false)} className={`flex items-center gap-2 rounded-lg text-lg font-semibold tracking-tight ${focus}`}>
          <Image src="/images/Logo.png" alt="" width={32} height={32} priority className="size-8 rounded-lg" />
          <span>{SITE_NAME}</span>
        </Link>
        <div className="mr-auto hidden items-center gap-1 md:flex">{navLinks(false)}</div>
        <div className="ml-auto flex items-center gap-2">
          <Form action="/discover" onSubmit={() => setOpen(false)} className="hidden sm:block">
            <label className="flex h-9 w-56 items-center gap-2 rounded-lg border border-borders bg-background px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 lg:w-72">
              <span className="sr-only">Search servers</span>
              <Icon icon={search} ssr className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <input
                ref={navSearch}
                name="search"
                type="search"
                maxLength={100}
                placeholder="Search servers..."
                aria-keyshortcuts="/ Control+K Meta+K"
                className="peer min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-muted"
              />
              <kbd className="rounded border border-borders px-1.5 font-mono text-[10px] text-muted peer-focus:hidden" aria-hidden="true">
                /
              </kbd>
            </label>
          </Form>
          <Link
            href="/compare"
            onClick={() => setOpen(false)}
            aria-label={`Watchlist, ${watched} server${watched === 1 ? "" : "s"}`}
            aria-current={pathname === "/compare" ? "page" : undefined}
            className={`relative inline-flex size-9 items-center justify-center rounded-lg border border-borders bg-background text-primary transition-colors hover:border-accent hover:text-accent ${focus}`}
          >
            <Icon icon={star} ssr className="size-4" aria-hidden="true" />
            {watched > 0 && (
              <span className="absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-white" aria-hidden="true">
                {watched}
              </span>
            )}
          </Link>
          <ThemeToggle initialTheme={initialTheme} />
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className={`inline-flex size-9 items-center justify-center rounded-lg border border-borders bg-background text-primary transition-colors hover:border-accent hover:text-accent md:hidden ${focus}`}
          >
            <Icon icon={open ? close : menu} ssr className="size-5" aria-hidden="true" />
          </button>
        </div>
      </nav>
      {open && (
        <div id="mobile-nav" className="container mx-auto flex flex-col gap-1 border-t border-borders py-3 md:hidden">
          {navLinks(true)}
        </div>
      )}
    </header>
  );
}
