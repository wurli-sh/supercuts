// Reference buyer: deterministic policy, no LLM. Drives only MCP tools (erebus DoD #4).
import type { ToolClient } from "./mcp.ts";

export interface DealPlan { seller: string; serviceId: string; offer: string; mode?: "shielded" | "public"; maxPrice: string; approveIfAsked?: boolean }
export interface DealOutcome { dealId: string; state: string; steps: { tool: string; state: string; ms: number }[]; settlement?: { kind: string; txHash: string; inlineFunding?: boolean }; reason?: string }

export async function runDeal(c: ToolClient, plan: DealPlan): Promise<DealOutcome> {
  const steps: DealOutcome["steps"] = [];
  const step = async <T extends { state?: string }>(tool: string, args: Record<string, unknown>) => {
    const t0 = Date.now();
    const r = await c.call<T>(tool, args);
    steps.push({ tool, state: String(r.state ?? ""), ms: Date.now() - t0 });
    return r;
  };
  const { dealId } = await c.call<{ dealId: string }>("open_negotiation", { seller: plan.seller });
  let st = await step<{ state: string; last?: { from: string; type: string; amount?: string }; reason?: string; settlement?: DealOutcome["settlement"] }>("propose_offer", { dealId, serviceId: plan.serviceId, amount: plan.offer, mode: plan.mode });
  if (st.state === "negotiating" && st.last?.type === "counter") {
    if (BigInt(st.last.amount!) > BigInt(Math.round(Number(plan.maxPrice) * 1e6))) return { dealId, state: "abandoned", steps, reason: "counter above maxPrice" };
    st = await step("accept_offer", { dealId });
  }
  if (st.state === "needs-owner-approval") {
    if (!plan.approveIfAsked) return { dealId, state: st.state, steps, reason: st.reason };
    st = await step("approve_payment", { dealId });
  }
  if (st.state !== "agreed") return { dealId, state: st.state, steps, reason: st.reason };
  st = await step("settle_deal", { dealId });
  return { dealId, state: st.state, steps, settlement: st.settlement };
}
