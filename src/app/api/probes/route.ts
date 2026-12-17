import { getProbePage } from "@/lib/atlas/queries";

// Active RIPE Atlas probes, 25 per page; same filters as the /probes page.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return Response.json(
    await getProbePage({
      search: params.get("search") ?? "",
      country: params.get("country")?.toUpperCase() ?? "",
      status: params.get("status") ?? "",
      anchor: params.get("anchor") === "true",
      page: Number(params.get("page") ?? 1),
    }),
  );
}
