import { internalJob } from "@/lib/internal";
import { syncIperf3List } from "@/lib/iperf3/sync";

export const maxDuration = 3600;

export const POST = internalJob("iperf3 list sync", () => syncIperf3List());
