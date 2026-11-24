import { describe, expect, it } from "vitest";
import { decideBuyer, decideSeller, requiredMode, policyFromChain, type Policy } from "../src/policy.ts";

const U = 1_000_000n;
const P = (o: Partial<Policy> = {}): Policy => ({ perDealLimit: 40n * U, dailyLimit: 100n * U, minCounterpartyTier: 1, shieldedAbove: 5n * U, allowPublic: true, ...o });
const party = (tier = 1, o: Partial<Policy> = {}) => ({ tier, policy: P(o) });

describe("policy engine", () => {
  it.each([
    ["accept shielded", { amount: 37n * U, mode: "shielded" }, { action: "accept", mode: "shielded" }],
    ["public under shieldedAbove", { amount: 3n * U, mode: "public" }, { action: "accept", mode: "public" }],
    ["public above shieldedAbove is a downgrade", { amount: 6n * U, mode: "public" }, { action: "reject", reason: "mode-downgrade" }],
    ["over per-deal", { amount: 45n * U, mode: "shielded" }, { action: "needs-owner-approval", reason: "per-deal-limit", mode: "shielded" }],
    ["over daily", { amount: 30n * U, mode: "shielded", spentToday: 80n * U }, { action: "needs-owner-approval", reason: "daily-limit", mode: "shielded" }],
    ["approved", { amount: 45n * U, mode: "shielded", approved: true }, { action: "accept", mode: "shielded" }],
  ] as const)("buyer: %s", (_n, i, want) => {
    expect(decideBuyer({ self: party(), seller: party(1, { perDealLimit: 100n * U, dailyLimit: 1000n * U, shieldedAbove: 10n * U }), spentToday: 0n, ...i })).toEqual(want);
  });
  it("buyer tier and seller rules", () => {
    expect(decideBuyer({ self: party(), seller: party(0), amount: U, mode: "shielded", spentToday: 0n })).toEqual({ action: "reject", reason: "counterparty-tier" });
    expect(decideBuyer({ self: party(0), seller: party(1, { minCounterpartyTier: 1 }), amount: U, mode: "shielded", spentToday: 0n })).toEqual({ action: "reject", reason: "own-tier-too-low" });
    expect(decideBuyer({ self: party(), seller: party(1, { allowPublic: false }), amount: U, mode: "public", spentToday: 0n })).toEqual({ action: "reject", reason: "seller-requires-shielded" });
    expect(decideBuyer({ self: party(), seller: party(1, { perDealLimit: U }), amount: 2n * U, mode: "shielded", spentToday: 0n })).toEqual({ action: "reject", reason: "seller-limit" });
    expect(decideBuyer({ self: party(1, { allowPublic: false }), seller: party(), amount: U, mode: "shielded", spentToday: 0n })).toEqual({ action: "accept", mode: "shielded" });
  });
  it("seller fixed-price strategy", () => {
    const base = { self: party(1, { perDealLimit: 100n * U }), buyer: party(), price: 37n * U, revision: 1 };
    expect(decideSeller({ ...base, amount: 40n * U, mode: "shielded" })).toEqual({ action: "counter", amount: 37n * U, mode: "shielded" });
    expect(decideSeller({ ...base, amount: 37n * U, mode: "shielded" })).toEqual({ action: "accept", mode: "shielded" });
    expect(decideSeller({ ...base, amount: 37n * U, mode: "public" })).toEqual({ action: "counter", amount: 37n * U, mode: "shielded" });
    expect(decideSeller({ ...base, buyer: party(0), amount: 37n * U, mode: "shielded" })).toEqual({ action: "reject", reason: "counterparty-tier" });
    expect(decideSeller({ ...base, amount: 200n * U, mode: "shielded" })).toEqual({ action: "reject", reason: "seller-limit" });
    expect(decideSeller({ ...base, amount: 30n * U, mode: "shielded", revision: 4 })).toEqual({ action: "reject", reason: "no-agreement" });
  });
  it("helpers", () => {
    expect(requiredMode(P({ allowPublic: false }), 1n, "public")).toBe("shielded");
    expect(requiredMode(P(), 1n, "public")).toBe("public");
    expect(policyFromChain({ perDealLimit: 1n, dailyLimit: 2n, minCounterpartyTier: 1, shieldedAbove: 3n, allowPublic: true }).dailyLimit).toBe(2n);
  });
});
