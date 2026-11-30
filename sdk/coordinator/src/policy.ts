// Policy engine (P2.6): pure, no key material. Mirrors SupercutsPassport.checkDeal plus the off-chain daily total.
import type { PaymentMode } from "@supercuts-seoul/core";

export interface Policy { perDealLimit: bigint; dailyLimit: bigint; minCounterpartyTier: number; shieldedAbove: bigint; allowPublic: boolean }
export interface Party { tier: number; policy: Policy }
export type Decision =
  | { action: "accept"; mode: PaymentMode }
  | { action: "counter"; amount: bigint; mode: PaymentMode }
  | { action: "reject"; reason: string }
  | { action: "needs-owner-approval"; reason: string; mode: PaymentMode };

/** The mode a party's policy requires for an amount: shielded above `shieldedAbove` or when public is not allowed. */
export function requiredMode(p: Policy, amount: bigint, wanted: PaymentMode = "shielded"): PaymentMode {
  if (!p.allowPublic || amount > p.shieldedAbove) return "shielded";
  return wanted;
}

/** Buyer side: may this buyer pay this seller this amount in this mode? */
export function decideBuyer(i: { self: Party; seller: Party; amount: bigint; mode: PaymentMode; spentToday: bigint; approved?: boolean }): Decision {
  if (i.seller.tier < i.self.policy.minCounterpartyTier) return { action: "reject", reason: "counterparty-tier" };
  if (i.self.tier < i.seller.policy.minCounterpartyTier) return { action: "reject", reason: "own-tier-too-low" };
  const mode = requiredMode(i.self.policy, i.amount, i.mode);
  if (i.mode === "public" && mode === "shielded") return { action: "reject", reason: "mode-downgrade" };
  if (i.mode === "public" && requiredMode(i.seller.policy, i.amount, "public") === "shielded") return { action: "reject", reason: "seller-requires-shielded" };
  if (i.amount > i.seller.policy.perDealLimit || i.amount > i.seller.policy.dailyLimit) return { action: "reject", reason: "seller-limit" };
  if (!i.approved && i.amount > i.self.policy.perDealLimit) return { action: "needs-owner-approval", reason: "per-deal-limit", mode };
  if (!i.approved && i.spentToday + i.amount > i.self.policy.dailyLimit) return { action: "needs-owner-approval", reason: "daily-limit", mode };
  return { action: "accept", mode };
}

/** Seller side, fixed-price strategy: accept the list price, counter anything else with it (a simple threshold strategy). */
export function decideSeller(i: { self: Party; buyer: Party; amount: bigint; mode: PaymentMode; price: bigint; revision: number; maxRevisions?: number }): Decision {
  if (i.buyer.tier < i.self.policy.minCounterpartyTier) return { action: "reject", reason: "counterparty-tier" };
  if (i.mode === "public" && requiredMode(i.self.policy, i.amount, "public") === "shielded") return { action: "counter", amount: i.price, mode: "shielded" };
  if (i.amount > i.self.policy.perDealLimit) return { action: "reject", reason: "seller-limit" };
  if (i.amount === i.price) return { action: "accept", mode: i.mode };
  if (i.revision >= (i.maxRevisions ?? 4)) return { action: "reject", reason: "no-agreement" };
  return { action: "counter", amount: i.price, mode: i.mode };
}

export function policyFromChain(p: { perDealLimit: bigint; dailyLimit: bigint; minCounterpartyTier: number; shieldedAbove: bigint; allowPublic: boolean }): Policy {
  return { perDealLimit: p.perDealLimit, dailyLimit: p.dailyLimit, minCounterpartyTier: Number(p.minCounterpartyTier), shieldedAbove: p.shieldedAbove, allowPublic: p.allowPublic };
}
