// One public (non-shielded) deal on HSK mainnet so the explorer shows a PublicSettlement on 177.
// The persistent M1 buyer buys pixel's 1.0 "sticker" in public mode; EIP-3009 transfer submitted by the relayer.
//   node scripts/mainnet-public-deal.ts
// The 1 USDC.e goes to the pixel seller's passport wallet (public); it does not recycle like M1.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseEther, formatEther, type Address } from "viem";
import { formatUnits } from "@supercuts-seoul/core";
import { HttpRelayer } from "@supercuts-seoul/coordinator";
import { Contracts } from "@supercuts-seoul/evm";
import { connect, runDeal, type ToolClient } from "../agents/src/index.ts";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { U } from "./lib/localnet.ts";
import { startRemotenet } from "./lib/remotenet.ts";
import { loadApprovals } from "./lib/ops.ts";

const PRICE = "1";
const ap = loadApprovals();
if (!ap.ok) throw new Error(`H-0: ${ap.errors.join("; ")}`);
if (U(PRICE) > U(String(ap.approvals.maxMainnetSpendUsdc))) throw new Error("deal exceeds maxMainnetSpendUsdc");

const r = await startRemotenet({ network: "hsk-mainnet", rail: "eip3009" });
const clients: ToolClient[] = [];
try {
  const rh = (await new HttpRelayer(r.relayerUrl).health()) as { ok?: boolean; network?: string };
  if (rh.network !== "hsk-mainnet") throw new Error(`relayer serves ${rh.network}`);
  const gas = await r.pub.getBalance({ address: r.relayerAddress });
  if (gas < parseEther("0.5")) throw new Error(`relayer holds ${formatEther(gas)} HSK`);

  const buyerHome = join(homedir(), ".supercuts", "hosted", "hsk-mainnet-m1-buyer");
  if (!existsSync(join(buyerHome, "keys", "agent.json"))) throw new Error(`no M1 buyer home at ${buyerHome}`);
  const init = await cli.init(buyerHome, { network: "hsk-mainnet", relayerUrl: r.relayerUrl, fundingRail: "eip3009", pollMs: 1_500, role: "buyer" });
  const buyer = init.wallet as Address;
  const ctr = new Contracts(r.pub, r.d);
  const before = await ctr.balanceOf(buyer);
  if (before < U(PRICE)) throw new Error(`buyer holds ${formatUnits(before)} USDC.e`);

  const A = await connect("buyer", buyerHome, { SUPERCUTS_ARTIFACTS_DIR: r.artifactsDir, SUPERCUTS_MCP_APPROVALS: "owner-preauthorized" });
  clients.push(A);
  const deal = await runDeal(A, { seller: r.handle("pixel"), serviceId: "sticker", offer: PRICE, mode: "public", maxPrice: PRICE });
  const after = await ctr.balanceOf(buyer);
  const ok = deal.state === "delivered" && deal.settlement?.kind === "eip3009" && before - after === U(PRICE);
  console.log(JSON.stringify({ ok, state: deal.state, settlement: deal.settlement, buyer, before: formatUnits(before), after: formatUnits(after), relayerGasBefore: formatEther(gas) }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  process.exitCode = ok ? 0 : 1;
} finally {
  for (const c of clients) await c.close().catch(() => {});
}
process.exit();
