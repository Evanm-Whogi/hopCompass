import { getIperf3Servers } from "@/lib/iperf3/queries";

// The whole active iperf3 directory (a few hundred rows), unpaged.
export async function GET() {
  return Response.json({ servers: await getIperf3Servers() });
}
