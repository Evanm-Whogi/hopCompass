"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AREAS, literalFamily, MAX_PROBES, PROTOCOLS, type Protocol, type SourceType } from "@/lib/atlas/trace";
import { formatNumber } from "@/lib/format";

export type TraceFormValues = { target: string; af: 4 | 6; type: SourceType; value: string; count: number; protocol: Protocol; port: string };

const control = "h-11 w-full rounded-lg border border-borders bg-background px-3 text-sm text-primary outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";
const label = "mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted";

export default function TraceForm({ countries, initial }: { countries: { code: string; name: string; total: number }[]; initial: TraceFormValues }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<TraceFormValues>) => setValues((current) => ({ ...current, ...patch }));
  const literal = literalFamily(values.target.trim().replace(/^\[|\]$/g, ""));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/trace", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          target: values.target,
          af: values.af,
          from: { type: values.type, value: values.value },
          count: values.count,
          protocol: values.protocol,
          ...(values.protocol === "TCP" && { port: values.port }),
        }),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.url) throw new Error(body.error ?? "Something went wrong. Try again.");
      router.push(body.url);
    } catch (failure) {
      setError((failure as Error).message);
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" aria-describedby={error ? "trace-error" : undefined}>
      <div className={`grid gap-4 ${values.protocol === "TCP" ? "md:grid-cols-[minmax(0,1fr)_120px_120px_110px]" : "md:grid-cols-[minmax(0,1fr)_120px_120px]"}`}>
        <div>
          <label htmlFor="trace-target" className={label}>
            Target
          </label>
          <input
            id="trace-target"
            required
            autoFocus={!initial.target}
            value={values.target}
            onChange={(event) => set({ target: event.target.value })}
            maxLength={253}
            placeholder="example.com or 203.0.113.7"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={`${control} font-mono`}
          />
        </div>
        <div>
          <label htmlFor="trace-af" className={label}>
            IP version
          </label>
          <select id="trace-af" value={literal ?? values.af} disabled={literal !== null} onChange={(event) => set({ af: Number(event.target.value) as 4 | 6 })} className={control}>
            <option value={4}>IPv4</option>
            <option value={6}>IPv6</option>
          </select>
        </div>
        <div>
          <label htmlFor="trace-protocol" className={label}>
            Protocol
          </label>
          <select id="trace-protocol" value={values.protocol} onChange={(event) => set({ protocol: event.target.value as Protocol })} aria-describedby="trace-protocol-help" className={control}>
            {PROTOCOLS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {values.protocol === "TCP" && (
          <div>
            <label htmlFor="trace-port" className={label}>
              Port
            </label>
            <input id="trace-port" required inputMode="numeric" value={values.port} onChange={(event) => set({ port: event.target.value })} maxLength={5} className={`${control} font-mono`} />
          </div>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)_140px]">
        <div>
          <label htmlFor="trace-from" className={label}>
            Run from
          </label>
          <select
            id="trace-from"
            value={values.type}
            onChange={(event) => {
              const type = event.target.value as SourceType;
              set({ type, value: type === "area" ? "WW" : type === "country" ? (countries[0]?.code ?? "") : "", count: type === "probe" ? 1 : Math.max(values.count, 1) });
            }}
            className={control}
          >
            <option value="area">Region</option>
            <option value="country">Country</option>
            <option value="asn">Network (ASN)</option>
            <option value="probe">A specific probe</option>
          </select>
        </div>
        <div>
          <label htmlFor="trace-value" className={label}>
            {values.type === "area" ? "Region" : values.type === "country" ? "Country" : values.type === "asn" ? "AS number" : "Probe ID"}
          </label>
          {values.type === "area" ? (
            <select id="trace-value" value={values.value} onChange={(event) => set({ value: event.target.value })} className={control}>
              {AREAS.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          ) : values.type === "country" ? (
            <select id="trace-value" value={values.value} onChange={(event) => set({ value: event.target.value })} className={control}>
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name} ({formatNumber(country.total)} probes)
                </option>
              ))}
            </select>
          ) : (
            <input
              id="trace-value"
              required
              inputMode="numeric"
              value={values.value}
              onChange={(event) => set({ value: event.target.value })}
              maxLength={12}
              placeholder={values.type === "asn" ? "AS3320" : "6307"}
              className={`${control} font-mono`}
            />
          )}
        </div>
        <div>
          <label htmlFor="trace-count" className={label}>
            Probes
          </label>
          <select
            id="trace-count"
            value={values.type === "probe" ? 1 : values.count}
            disabled={values.type === "probe"}
            onChange={(event) => set({ count: Number(event.target.value) })}
            className={control}
          >
            {Array.from({ length: MAX_PROBES }, (_, index) => (
              <option key={index} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p id="trace-protocol-help" className="text-xs text-muted">
        ICMP is the classic traceroute. If the target doesn&apos;t answer, try TCP to a port it serves (443 for websites): many hosts drop ICMP but answer there.
      </p>
      {error && (
        <p id="trace-error" role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-500">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-11 rounded-lg bg-accent px-6 text-sm font-semibold text-white hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
      >
        {pending ? "Starting…" : "Run traceroute"}
      </button>
    </form>
  );
}
