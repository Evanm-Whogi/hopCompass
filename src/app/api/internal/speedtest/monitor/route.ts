import { internalJob } from "@/lib/internal";
import { monitorServers } from "@/lib/speedtest/monitor";

export const maxDuration = 3600;

export const POST = internalJob("Speedtest monitoring", (request) => monitorServers({ all: new URL(request.url).searchParams.get("all") === "true" }));
