// Page URLs, shared by pages, components, feeds and the sitemap.
export const countryHref = (code: string) => `/country/${code}`;
export const asnHref = (asn: number) => `/asn/${asn}`;
export const sponsorHref = (sponsor: string) => `/sponsor/${encodeURIComponent(sponsor)}`;
export const speedtestHref = (id: number) => `/speedtest/${id}`;
export const iperf3Href = (id: number) => `/iperf3/${id}`;
export const probeHref = (id: number) => `/probes/${id}`;
export const traceHref = (id: number) => `/trace/${id}`;
