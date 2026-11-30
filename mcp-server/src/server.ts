// Role-scoped MCP server (D-13, P2.8). SUPERCUTS_ROLE picks the tool set; tools return structured JSON plus a short
// text summary and never return key material, note secrets or raw signed bytes.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Hex } from "viem";
import { formatUnits, parseUnits, toJson, type Role } from "@supercuts-seoul/core";
import {
  BuyerCoordinator, discloseDeal, notePub, prefund, SellerCoordinator, verifyDisclosure, wallet, type Agent, type SealedDisclosure,
} from "@supercuts-seoul/coordinator";
import { newTransportKeys } from "@supercuts-seoul/transport";
import { hexToBytes } from "viem";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };

export const TOOLS: Record<Role, string[]> = {
  buyer: ["get_my_account", "find_agents", "get_passport", "prefund", "open_negotiation", "propose_offer", "counter_offer", "accept_offer", "settle_deal", "deal_status", "approve_payment", "disclose_deal"],
  seller: ["get_my_account", "list_negotiations", "respond_offer", "accept_offer", "deal_status", "deliver", "withdraw", "disclose_deal"],
  auditor: ["verify_disclosure"],
};

const amount = z.string().regex(/^\d+(\.\d{1,6})?$/).describe("USDC amount, e.g. \"37\" or \"3.7\"");
const dealId = z.string().regex(/^\d{1,39}$/);
const out = (summary: string, data: unknown) => {
  const json = JSON.parse(toJson(data));
  return { content: [{ type: "text" as const, text: `${summary}\n${JSON.stringify(json)}` }], structuredContent: json as Record<string, unknown> };
};
const fail = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: (e as Error).message.split("\n")[0] }] });
const wrap = <A,>(fn: (a: A) => Promise<ReturnType<typeof out>>) => async (a: A) => { try { return await fn(a); } catch (e) { return fail(e); } };

export function createMcpServer(role: Role, agent: Agent, extra: { seller?: SellerCoordinator } = {}): McpServer {
  const s = new McpServer({ name: `supercuts-${role}`, version: pkg.version });
  const ctx = agent.ctx;

  if (role === "buyer") {
    const b = new BuyerCoordinator(ctx);
    s.registerTool("get_my_account", { description: "This agent's wallet, passport, token balance and private (shielded) balance.", inputSchema: {} }, wrap(async () => {
      const p = await ctx.passport(ctx.wallet);
      const [token, shielded] = await Promise.all([ctx.contracts.balanceOf(ctx.wallet), b.sync().then(() => wallet(ctx).balance())]);
      return out(`wallet ${ctx.wallet}: ${formatUnits(token)} USDC public, ${formatUnits(shielded)} USDC private`, {
        wallet: ctx.wallet, handle: p?.handle ?? null, tier: p?.tier ?? null, network: ctx.d.net.name, tokenBalance: formatUnits(token), shieldedBalance: formatUnits(shielded),
        noteKey: notePub(agent.keys), transportKey: agent.keys.transport.publicKey, rail: ctx.rail, db: agent.adapter,
      });
    }));
    s.registerTool("find_agents", { description: "Sellers with a passport and an A2A endpoint.", inputSchema: {} }, wrap(async () => {
      const a = await b.findAgents();
      return out(`${a.length} sellers`, { agents: a });
    }));
    s.registerTool("get_passport", { description: "A passport by handle or wallet: tier, keys, endpoint, policy.", inputSchema: { who: z.string() } }, wrap(async ({ who }) => {
      const p = await b.getPassport(who);
      return out(`${p.handle}: tier ${p.tier}`, { handle: p.handle, wallet: p.wallet, owner: p.owner, tier: p.tier, endpoint: p.endpoint, policy: p.policy });
    }));
    s.registerTool("prefund", { description: "Deposit a fixed amount (1, 5, 10, 50, 100) into the private pool ahead of deals. Recommended before dealing.", inputSchema: { amount } }, wrap(async ({ amount: a }) => {
      const r = await prefund(ctx, parseUnits(a));
      return out(`deposited ${a} into the pool (${r.rail})`, { commitmentPrefix: r.commitment.slice(0, 10), amount: formatUnits(r.amount), vault: r.vault, fundingTx: r.fundingTx, claimTx: r.claimTx, flowId: r.flowId, rail: r.rail });
    }));
    s.registerTool("open_negotiation", { description: "Open a deal with a seller (by handle); verifies its agent card against its passport.", inputSchema: { seller: z.string() } }, wrap(async ({ seller }) => {
      const r = await b.openNegotiation(seller);
      return out(`deal ${r.dealId} opened with ${seller}`, r);
    }));
    s.registerTool("propose_offer", { description: "Offer an amount for a service. Mode defaults to shielded; policy may force shielded.", inputSchema: { dealId, serviceId: z.string(), amount, mode: z.enum(["shielded", "public"]).optional() } },
      wrap(async ({ dealId: id, serviceId, amount: a, mode }) => { const st = await b.proposeOffer(id, { serviceId, amount: parseUnits(a), mode }); return out(`deal ${id}: ${st.state}`, st); }));
    s.registerTool("counter_offer", { description: "Counter the seller's last terms with a new amount.", inputSchema: { dealId, amount } },
      wrap(async ({ dealId: id, amount: a }) => { const st = await b.counterOffer(id, parseUnits(a)); return out(`deal ${id}: ${st.state}`, st); }));
    s.registerTool("accept_offer", { description: "Accept the seller's counter; both sides sign the agreement.", inputSchema: { dealId } },
      wrap(async ({ dealId: id }) => { const st = await b.acceptOffer(id); return out(`deal ${id}: ${st.state}`, st); }));
    s.registerTool("approve_payment", { description: "Owner approval for a deal over the policy's per-deal or daily limit. Only works when the owner pre-authorized MCP approvals; otherwise the owner runs `supercuts deal approve <dealId>`.", inputSchema: { dealId } },
      wrap(async ({ dealId: id }) => {
        // the agent must not lift its owner's limits by itself: MCP approval needs an explicit owner pre-authorization
        // (SUPERCUTS_MCP_APPROVALS=owner-preauthorized, set by the owner or a scripted test owner, plan §0 rule 4)
        if (process.env.SUPERCUTS_MCP_APPROVALS !== "owner-preauthorized") throw new Error("owner approval required: the owner runs `supercuts deal approve <dealId>`");
        const st = await b.approvePayment(id);
        return out(`deal ${id}: ${st.state}`, st);
      }));
    s.registerTool("settle_deal", { description: "Pay an agreed deal (shielded transfer or public payment) and wait for delivery. Never call twice for a pending deal: use deal_status.", inputSchema: { dealId } },
      wrap(async ({ dealId: id }) => {
        const pending = (await ctx.store.listOps()).filter((o) => o.dealId === id);
        if (pending.length) { await b.recover(); return out(`deal ${id}: resumed from the journal`, await b.status(id)); }
        const st = await b.settleDeal(id);
        return out(`deal ${id}: ${st.state}`, st);
      }));
    s.registerTool("deal_status", { description: "Current state of a deal, including pending operations.", inputSchema: { dealId } },
      wrap(async ({ dealId: id }) => { const st = await b.status(id); return out(`deal ${id}: ${st.state}`, st); }));
  }

  if (role === "seller") {
    const sc = extra.seller;
    const need = () => { if (!sc) throw new Error("no seller agent in this process (run `supercuts seller serve`)"); return sc; };
    s.registerTool("get_my_account", { description: "This seller's wallet, passport and unused spend tags.", inputSchema: {} }, wrap(async () => {
      const h = await need().health();
      return out(`${h.handle}: ${h.unusedTags} unused tags`, { wallet: ctx.wallet, ...h });
    }));
    s.registerTool("list_negotiations", { description: "Deals this seller is part of.", inputSchema: {} }, wrap(async () => out("negotiations", { deals: await need().listNegotiations() })));
    s.registerTool("deal_status", { description: "State of one deal.", inputSchema: { dealId } }, wrap(async ({ dealId: id }) => {
      const d = await ctx.store.getDeal(id);
      if (!d) throw new Error("unknown deal");
      return out(`deal ${id}: ${d.state}`, { dealId: id, state: d.state, mode: d.mode, buyer: d.counterparty });
    }));
    for (const name of ["respond_offer", "accept_offer", "deliver"]) {
      s.registerTool(name, { description: "Handled automatically by the seller policy (fixed-price strategy) when an envelope arrives; returns the deal's state.", inputSchema: { dealId } },
        wrap(async ({ dealId: id }) => { const d = await ctx.store.getDeal(id); return out(`deal ${id}: ${d?.state ?? "unknown"} (automatic)`, { dealId: id, state: d?.state ?? null, automatic: true }); }));
    }
    s.registerTool("withdraw", { description: "Withdraw received payments locally (`supercuts seller withdraw`); proving happens on the owner's machine only.", inputSchema: {} },
      wrap(async () => out("run `supercuts seller withdraw --seller <url> --to <address>` on the owner's machine", { local: true })));
  }

  if (role === "buyer" || role === "seller") {
    s.registerTool("disclose_deal", { description: "Encrypt one deal's agreement, signatures, transcript and settlement to an auditor's X25519 key.", inputSchema: { dealId, auditorKey: z.string().regex(/^0x[0-9a-fA-F]{64}$/) } },
      wrap(async ({ dealId: id, auditorKey }) => {
        const pkg = await discloseDeal(ctx.store, id, auditorKey as Hex, ctx.d.net.chainId);
        return out(`disclosure package for deal ${id}`, { package: pkg });
      }));
  }

  if (role === "auditor") {
    s.registerTool("verify_disclosure", { description: "Decrypt and verify a disclosure package: terms, signatures, transcript, settlement at a finalized block.", inputSchema: { package: z.record(z.string(), z.unknown()), requireFinalized: z.boolean().optional() } },
      wrap(async ({ package: pkg, requireFinalized }) => {
        const k = JSON.parse(readFileSync(join(agent.home, "keys", "agent.json"), "utf8")) as { transport: Hex };
        const r = await verifyDisclosure(pkg as unknown as SealedDisclosure, newTransportKeys(hexToBytes(k.transport)), ctx.d.pub, agent.deployment, { finalized: requireFinalized !== false });
        return out(`disclosure ${r.ok ? "verified" : "FAILED"}: deal ${r.dealId}, ${formatUnits(BigInt(r.amount))} USDC, ${r.mode}`, r);
      }));
  }
  return s;
}
