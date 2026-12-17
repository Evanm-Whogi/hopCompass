import { median } from "@/lib/insights";

// Times WebSocket PING/PONG round trips from the visitor's browser to an Ookla server's /ws endpoint
// (the one speedtest.net's own web client uses). Resolves the median in ms, or null if unreachable.
// wss only: an https page may not open ws://, so callers pass servers whose TLS check passed.
export function measureLatency(host: string, pings = 5, timeoutMs = 8000) {
  return new Promise<number | null>((resolve) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(`wss://${host}/ws`);
    } catch {
      return resolve(null);
    }

    const samples: number[] = [];
    let sentAt = 0;
    const finish = (value: number | null) => {
      clearTimeout(timer);
      socket.close();
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);
    const ping = () => {
      sentAt = performance.now();
      socket.send(`PING ${Date.now()}\n`);
    };

    socket.onopen = ping;
    socket.onmessage = () => {
      samples.push(performance.now() - sentAt);
      if (samples.length < pings) ping();
      else finish(Math.round(median(samples)!));
    };

    socket.onerror = () => finish(null);
  });
}
