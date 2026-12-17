"use client";

import { useId, useRef, useState } from "react";
import { serviceOptions, type Service } from "@/lib/discover";

export type Filters = { search: string; health: string; ipType: string; country: string };

type TableFiltersProps = {
  // health and ipType are optional so a caller can render its own controls for them.
  filters: Pick<Filters, "search" | "country"> & Partial<Pick<Filters, "health" | "ipType">>;
  onChange: (key: keyof Filters, value: string) => void;
};

const controlClass = "h-11 rounded-lg border border-borders bg-foreground px-3 text-sm text-primary outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/20";

// `services` (the all-services directory only) adds a checkbox menu for which services to list.
export default function TableFilters({
  filters,
  onChange,
  countries,
  services,
  onServicesChange,
  className,
}: TableFiltersProps & { countries: string[]; className?: string; services?: Service[]; onServicesChange?: (services: Service[]) => void }) {
  const countrySearchId = useId();
  const [countrySearch, setCountrySearch] = useState("");
  const countryMenu = useRef<HTMLDetailsElement>(null);
  const countryQuery = countrySearch.trim().toLowerCase();
  const matchingCountries = countries.filter((name) => name.toLowerCase().includes(countryQuery));

  const columns = services ? "lg:grid-cols-[minmax(240px,1fr)_repeat(4,minmax(150px,190px))]" : "lg:grid-cols-[minmax(240px,1fr)_repeat(3,minmax(150px,190px))]";
  const serviceSummary =
    !services || services.length === serviceOptions.length
      ? "All services"
      : serviceOptions
          .filter(([value]) => services.includes(value))
          .map(([, label]) => label.replace(/ servers$/, ""))
          .join(", ");

  return (
    <div className={className ?? `mb-5 grid gap-3 sm:grid-cols-2 ${columns}`}>
      <label className="relative block">
        <span className="sr-only">Search servers</span>
        <svg className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          className={`${controlClass} w-full pl-10 placeholder:text-muted`}
          type="search"
          data-search-shortcut
          aria-keyshortcuts="/ Control+K Meta+K"
          placeholder="Search servers, hosts, locations, ASNs..."
          value={filters.search}
          onChange={(event) => onChange("search", event.target.value)}
        />
      </label>
      {filters.health !== undefined && (
        <label className="relative block">
          <span className="sr-only">Filter by health</span>
          <select className={`${controlClass} w-full appearance-none pr-9`} value={filters.health} onChange={(event) => onChange("health", event.target.value)}>
            <option value="">All health statuses</option>
            <option value="online">Online</option>
            <option value="degraded">Degraded</option>
            <option value="offline">Offline</option>
            <option value="unknown">Not checked</option>
          </select>
          <svg className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m5 7 5 5 5-5" />
          </svg>
        </label>
      )}
      {filters.ipType !== undefined && (
        <label className="relative block">
          <span className="sr-only">Filter by IP type</span>
          <select className={`${controlClass} w-full appearance-none pr-9`} value={filters.ipType} onChange={(event) => onChange("ipType", event.target.value)}>
            <option value="">All IP types</option>
            <option value="ipv4">IPv4 reachable</option>
            <option value="ipv6">IPv6 reachable</option>
          </select>
          <svg className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m5 7 5 5 5-5" />
          </svg>
        </label>
      )}
      {services && onServicesChange && (
        <details className="group relative">
          <summary className={`${controlClass} flex w-full cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden`}>
            <span className="sr-only">Services: </span>
            <span className="truncate">{serviceSummary}</span>
            <svg className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m5 7 5 5 5-5" />
            </svg>
          </summary>
          <fieldset className="absolute right-0 z-20 mt-2 w-full min-w-56 rounded-lg border border-borders bg-foreground p-2 shadow-xl">
            <legend className="sr-only">Services to list</legend>
            {serviceOptions.map(([value, label]) => {
              const checked = services.includes(value);
              // The last ticked service stays ticked: an empty list would show nothing.
              const last = checked && services.length === 1;

              return (
                <label
                  key={value}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-background ${last ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                  title={last ? "At least one service stays selected" : undefined}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    checked={checked}
                    disabled={last}
                    onChange={() =>
                      onServicesChange(checked ? services.filter((item) => item !== value) : serviceOptions.map(([option]) => option).filter((option) => option === value || services.includes(option)))
                    }
                  />
                  {label}
                </label>
              );
            })}
          </fieldset>
        </details>
      )}
      {countries.length > 0 && (
        <details ref={countryMenu} className="group relative">
          <summary className={`${controlClass} flex w-full cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden`} onClick={() => setCountrySearch("")}>
            <span className="truncate">{filters.country || "All countries"}</span>
            <svg className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m5 7 5 5 5-5" />
            </svg>
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-full min-w-56 rounded-lg border border-borders bg-foreground p-2 shadow-xl">
            <label className="sr-only" htmlFor={countrySearchId}>
              Search countries
            </label>
            <input
              id={countrySearchId}
              className={`${controlClass} mb-2 w-full`}
              type="search"
              placeholder="Search countries..."
              value={countrySearch}
              onChange={(event) => setCountrySearch(event.target.value)}
            />
            <div className="max-h-56 overflow-y-auto">
              {["", ...matchingCountries].map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={filters.country === name}
                  className="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-background focus:bg-background focus:outline-none aria-pressed:text-accent"
                  onClick={() => {
                    onChange("country", name);
                    countryMenu.current?.removeAttribute("open");
                    countryMenu.current?.querySelector("summary")?.focus();
                  }}
                >
                  {name || "All countries"}
                </button>
              ))}
              {countryQuery && matchingCountries.length === 0 && <p className="px-3 py-2 text-sm text-muted">No countries found.</p>}
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
