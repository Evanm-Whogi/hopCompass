import { serviceOptions, type Service } from "@/lib/discover";
import { getDirectoryPage } from "@/lib/overview";

// Speedtest servers, iperf3 servers and Atlas probes in one list: the homepage directory.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return Response.json(
    await getDirectoryPage({
      search: params.get("search") ?? "",
      health: params.get("health") ?? "",
      ipType: params.get("ipType") ?? "",
      country: params.get("country")?.slice(0, 100) ?? "",
      page: Number(params.get("page") ?? 1),
      sort: params.get("sort") ?? "",
      direction: params.get("direction") ?? "",
      // Comma-separated; unknown names are dropped.
      services: (params.get("services") ?? "").split(",").filter((name): name is Service => serviceOptions.some(([option]) => option === name)),
    }),
  );
}
