import { NextResponse, type NextRequest } from "next/server";
import { getPoolActivity } from "@/lib/chain";
import { EXPLORER_NETWORKS, findDeployment, primaryDeployment } from "@/lib/deployments";

/**
 * Read-only pool and passport activity: GET /api/pool-activity[?net=hsk-mainnet|hsp-testnet]. Only the explorer's
 * networks are served (D-37); the mock-USDC smoke run is not. Without `?net=` it serves the site's primary deployment.
 */
export async function GET(req: NextRequest) {
  const net = req.nextUrl.searchParams.get("net");
  const served = EXPLORER_NETWORKS.filter((n) => n.deployed).map((n) => n.name);
  const d = net ? (served.includes(net) ? findDeployment(net) : null) : primaryDeployment();
  if (!d) return NextResponse.json({ error: `unknown or undeployed network; served: ${served.join(", ") || "none"}` }, { status: 404 });
  const r = await getPoolActivity(d);
  if (!r.ok) return NextResponse.json({ network: d.name, error: "chain unreachable", detail: r.error }, { status: 502 });
  return NextResponse.json(r.data, { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } });
}
