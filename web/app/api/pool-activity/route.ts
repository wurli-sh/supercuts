import { NextResponse, type NextRequest } from "next/server";
import { getPoolActivity } from "@/lib/chain";
import { primaryDeployment } from "@/lib/deployments";

/**
 * Read-only pool and passport activity: GET /api/pool-activity. Only the real testnet deployment is served (D-37); the
 * mock-USDC smoke run is not. `?net=` is accepted for compatibility but must name that deployment.
 */
export async function GET(req: NextRequest) {
  const net = req.nextUrl.searchParams.get("net");
  const d = primaryDeployment();
  if (!d || (net && net !== d.name)) return NextResponse.json({ error: `unknown network; only ${d?.name ?? "none"} is served` }, { status: 404 });
  const r = await getPoolActivity(d);
  if (!r.ok) return NextResponse.json({ network: d.name, error: "chain unreachable", detail: r.error }, { status: 502 });
  return NextResponse.json(r.data, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
}
