import { internalJob } from "@/lib/internal";
import { monitorIperf3 } from "@/lib/iperf3/monitor";

export const maxDuration = 3600;

export const POST = internalJob("iperf3 monitoring", () => monitorIperf3());
