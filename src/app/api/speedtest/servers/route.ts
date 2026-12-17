import { getServerPage } from "@/lib/speedtest/queries";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const asn = Number(params.get("asn"));
  const countryCode = params.get("countryCode") ?? "";
  return Response.json(
    await getServerPage({
      search: params.get("search") ?? "",
      health: params.get("health") ?? "",
      ipType: params.get("ipType") ?? "",
      country: params.get("country") ?? "",
      countryCode: /^[A-Z]{2}$/.test(countryCode) ? countryCode : "",
      asn: Number.isSafeInteger(asn) && asn > 0 && asn <= 2147483647 ? asn : undefined,
      sponsor: params.get("sponsor")?.slice(0, 200) ?? "",
      page: Number(params.get("page") ?? 1),
      sort: params.get("sort") ?? "",
      direction: params.get("direction") ?? "",
    }),
  );
}
