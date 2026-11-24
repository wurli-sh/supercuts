import { NextResponse, type NextRequest } from "next/server";
import { getPoolActivity } from "@/lib/chain";
import { DEPLOYMENTS, findDeployment } from "@/lib/deployments";

/** Read-only pool and passport activity for one network: GET /api/pool-activity?net=<name>. */
export async function GET(req: NextRequest) {
  const net = req.nextUrl.searchParams.get("net");
  const d = findDeployment(net);
  if (!d) return NextResponse.json({ error: `unknown network; one of: ${DEPLOYMENTS.map((x) => x.name).join(", ")}` }, { status: 404 });
  const r = await getPoolActivity(d);
  if (!r.ok) return NextResponse.json({ network: d.name, error: "chain unreachable", detail: r.error }, { status: 502 });
  return NextResponse.json(r.data, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
}
