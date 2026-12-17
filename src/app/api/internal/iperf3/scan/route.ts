import { internalJob } from "@/lib/internal";
import { scanSpeedtestHosts } from "@/lib/iperf3/sync";

export const maxDuration = 3600;

export const POST = internalJob("iperf3 speedtest-host scan", () => scanSpeedtestHosts());
