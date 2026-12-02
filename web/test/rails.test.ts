import { beforeEach, describe, expect, it } from "vitest";
import type { Hex } from "viem";
import type { ActivityEvent } from "../lib/activity";
import { summarize } from "../lib/activity";
import { attachFunding, clearFundingMemo, type RailClient } from "../lib/rails";

const GATEWAY = "0x85Afd346143690AFbEc392524A8bae1e9ea8f500";
const RELAYER = "0x784cEE49987BFC47CEee8ad3AD88A470c29B19C1" as Hex;
const ASSET = "0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6";
const VAULT_HSP = "0x00000000000000000000000000000000000000a1" as Hex;
const VAULT_DIRECT = "0x00000000000000000000000000000000000000a2" as Hex;
const BUYER = "0x00000000000000000000000000000000000000b1" as Hex;
const SELLER = "0x00000000000000000000000000000000000000c1" as Hex;
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;

const base = (n: number, block: bigint) => ({ block, logIndex: n, tx: h(100 + n), time: null });
const EVENTS: ActivityEvent[] = [
  { ...base(1, 1_000n), kind: "depositClaimed", commitment: 1n, amount: 5_000_000n, vault: VAULT_HSP },
  { ...base(2, 2_000n), kind: "depositClaimed", commitment: 2n, amount: 5_000_000n, vault: VAULT_DIRECT },
  { ...base(3, 3_000n), kind: "publicSettlement", from: BUYER, to: SELLER, amount: 3_000_000n, dealCommitment: 3n },
  { ...base(4, 4_000n), kind: "noteInserted", index: 0n, commitment: 4n },
];

/** A fake chain: one funding transfer per recipient, sent by the gateway or by our relayer. */
function fakeChain(calls: string[] = []): RailClient {
  const funding: Record<string, { tx: Hex; block: bigint; sender: Hex }> = {
    [VAULT_HSP.toLowerCase()]: { tx: h(1), block: 990n, sender: GATEWAY as Hex },
    [VAULT_DIRECT.toLowerCase()]: { tx: h(2), block: 1_990n, sender: RELAYER },
    [SELLER.toLowerCase()]: { tx: h(3), block: 2_995n, sender: GATEWAY as Hex },
  };
  return {
    async getLogs({ args, fromBlock, toBlock }) {
      calls.push(`logs:${args.to}`);
      const f = funding[(args.to ?? "").toLowerCase()];
      return f && f.block >= fromBlock && f.block <= toBlock ? [{ transactionHash: f.tx, blockNumber: f.block }] : [];
    },
    async getTransaction({ hash }) {
      calls.push(`tx:${hash}`);
      const f = Object.values(funding).find((x) => x.tx === hash)!;
      return { from: f.sender };
    },
  };
}

const D = { name: "hsp-testnet", asset: ASSET, hspGateway: GATEWAY };

describe("attachFunding", () => {
  beforeEach(() => clearFundingMemo());

  it("tags transfers sent by HSP's gateway as via HSP and others as direct", async () => {
    const out = await attachFunding(fakeChain(), D, EVENTS);
    const by = (n: number) => out.find((e) => e.logIndex === n) as ActivityEvent & { via?: string; fundingTx?: Hex };
    expect(by(1)).toMatchObject({ via: "hsp", fundingTx: h(1) });
    expect(by(2)).toMatchObject({ via: "direct", fundingTx: h(2) });
    expect(by(3)).toMatchObject({ via: "hsp", fundingTx: h(3) });
    expect(by(4)).not.toHaveProperty("via");
    expect(summarize(out).counts.viaHsp).toBe(2);
  });

  it("does nothing on a network without an HSP gateway", async () => {
    const calls: string[] = [];
    const out = await attachFunding(fakeChain(calls), { ...D, hspGateway: null }, EVENTS);
    expect(calls).toEqual([]);
    expect(out.some((e) => "via" in e)).toBe(false);
  });

  it("memoises results, so a second load asks the chain nothing", async () => {
    await attachFunding(fakeChain(), D, EVENTS);
    const calls: string[] = [];
    const out = await attachFunding(fakeChain(calls), D, EVENTS);
    expect(calls).toEqual([]);
    expect(summarize(out).counts.viaHsp).toBe(2);
  });

  it("leaves an event untagged when the lookup fails, and retries it next time", async () => {
    const failing: RailClient = { getLogs: () => Promise.reject(new Error("rpc down")), getTransaction: () => Promise.reject(new Error("rpc down")) };
    const first = await attachFunding(failing, D, EVENTS);
    expect(first.some((e) => "via" in e)).toBe(false);
    const second = await attachFunding(fakeChain(), D, EVENTS);
    expect(summarize(second).counts.viaHsp).toBe(2);
  });
});
