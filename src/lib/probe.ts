// Network probing primitives shared by every service's monitor. isPublicIp is the SSRF guard: keep every connection behind it.
import { Resolver } from "node:dns/promises";
import { BlockList, connect, isIP } from "node:net";
import { connect as tlsConnect } from "node:tls";

// Short timeouts: a dead name should cost a monitor a few seconds, not the default ~minute of retries.
const resolver = new Resolver({ timeout: 2000, tries: 2 });

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  blocked.addSubnet(address, prefix);
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");

export function isPublicIp(address: string) {
  const family = isIP(address);
  return family === 4 ? !blocked.check(address) : family === 6 && globalIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}

export async function connectOnce(address: string, port: number, family: 4 | 6) {
  return new Promise<number | null>((resolve) => {
    const start = performance.now();
    const socket = connect({ host: address, port, family });
    const finish = (latency: number | null) => {
      socket.destroy();
      resolve(latency);
    };

    socket.setTimeout(3000);
    socket.once("connect", () => finish(Math.round(performance.now() - start)));
    socket.once("timeout", () => finish(null));
    socket.once("error", () => finish(null));
  });
}

export type Iperf3State = "ready" | "busy" | "closed" | "unreachable";

// iperf3 answers its 37-byte client cookie with one state byte: 9 = ready, 0xff = busy with another test.
// Closes right after, before any test starts, so it costs the operator one short connection.
// closed = TCP opened but no valid answer; unreachable = no TCP connection. latencyMs is the TCP connect time.
export async function iperf3Handshake(address: string, family: 4 | 6, port = 5201) {
  return new Promise<{ state: Iperf3State; latencyMs: number | null }>((resolve) => {
    const start = performance.now();
    let latencyMs: number | null = null;
    const socket = connect({ host: address, port, family });
    const finish = (state: Iperf3State) => {
      socket.destroy();
      resolve({ state: latencyMs === null ? "unreachable" : state, latencyMs });
    };

    socket.setTimeout(3000);
    socket.once("connect", () => {
      latencyMs = Math.round(performance.now() - start);
      socket.write("0".repeat(36) + "\0");
    });

    socket.once("data", (chunk) => finish(chunk[0] === 9 ? "ready" : chunk[0] === 0xff ? "busy" : "closed"));
    socket.once("timeout", () => finish("closed"));
    socket.once("error", () => finish("closed"));
    socket.once("end", () => finish("closed"));
  });
}

// Parses "name:port" and returns only public addresses, so callers never connect to private targets.
export async function resolveHost(host: string) {
  const match = /^([a-z0-9.-]+):(\d{1,5})$/i.exec(host);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) return null;
  const [name, port] = [match[1], Number(match[2])];
  // An IPv4 literal (common in the iperf3 list) needs no lookup.
  if (isIP(name) === 4) return { name, port, ipv4: isPublicIp(name) ? { address: name, family: 4 as const } : undefined, ipv6: undefined };
  const resolved = await resolveName(name);
  if (!resolved) return null;
  return { name, port, ipv4: resolved.ipv4 ? { address: resolved.ipv4, family: 4 as const } : undefined, ipv6: resolved.ipv6 ? { address: resolved.ipv6, family: 6 as const } : undefined };
}

// A hostname's first public IPv4 and IPv6 address; null if the name doesn't resolve at all.
// c-ares queries (resolver.resolve4/6), not dns.lookup: lookup runs on libuv's 4-thread pool, so a monitor or scan resolving
// hundreds of hosts would queue every other lookup in the app (page fetches, Atlas, RIPEstat) behind it.
export async function resolveName(name: string) {
  const [v4, v6] = await Promise.allSettled([resolver.resolve4(name), resolver.resolve6(name)]);
  if (v4.status === "rejected" && v6.status === "rejected") return null;
  const pick = (result: PromiseSettledResult<string[]>) => (result.status === "fulfilled" ? result.value.find(isPublicIp) : undefined);
  return { ipv4: pick(v4), ipv6: pick(v6) };
}

// Ookla servers answer "HI" with "HELLO <version> ..."; resolves the first line, or null.
export async function readBanner(address: string, port: number, family: 4 | 6) {
  return new Promise<string | null>((resolve) => {
    const socket = connect({ host: address, port, family });
    let data = "";
    const finish = (banner: string | null) => {
      socket.destroy();
      resolve(banner);
    };

    socket.setTimeout(3000);
    socket.once("connect", () => socket.write("HI\n"));
    socket.on("data", (chunk) => {
      data += chunk.toString("latin1");
      if (data.includes("\n") || data.length > 200) finish(data.split("\n")[0].trim().slice(0, 200));
    });

    socket.once("timeout", () => finish(data.trim() || null));
    socket.once("error", () => finish(null));
  });
}

// "HELLO 2.11 (2.11.0) 2024-..." -> "2.11.0"; falls back to the first word after HELLO.
export function parseVersion(banner: string | null) {
  return banner?.match(/^HELLO\s+\S+\s+\(([^)\s]+)\)/)?.[1] ?? banner?.match(/^HELLO\s+(\S+)/)?.[1] ?? null;
}

export async function readCertificate(address: string, port: number, servername: string) {
  return new Promise<{ subject: string; issuer: string; validTo: string; valid: boolean; error: string | null } | null>((resolve) => {
    // Unverified on purpose so an invalid certificate can still be described; `valid` reports the verification result.
    const socket = tlsConnect({ host: address, port, servername, rejectUnauthorized: false, ALPNProtocols: ["http/1.1"] });

    const finish = (cert: Awaited<ReturnType<typeof readCertificate>>) => {
      socket.destroy();
      resolve(cert);
    };

    socket.setTimeout(3000);
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      const name = (field: Record<string, string | string[] | undefined> | undefined) => [field?.CN ?? field?.O].flat()[0] ?? "Unknown";
      finish(
        cert?.valid_to
          ? { subject: name(cert.subject), issuer: name(cert.issuer), validTo: cert.valid_to, valid: socket.authorized, error: socket.authorizationError ? String(socket.authorizationError) : null }
          : null,
      );
    });

    socket.once("timeout", () => finish(null));
    socket.once("error", () => finish(null));
  });
}
