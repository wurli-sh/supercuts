// eth_getLogs on HSK RPCs refuses ranges above 100,000 blocks ("query exceeds max block range 100000"). Every event lookup
// from the deployment block must therefore page; this found the e2e:testnet auditor failure on 2026-11-27, once the
// hsp-testnet deployment was ~123k blocks old.
import { describe, expect, it } from "vitest";
import { eventsInChunks } from "../src/index.ts";

function fakeRpc(maxRange: number, hits: Record<number, string>) {
  const calls: [bigint, bigint][] = [];
  const fetch = async (from: bigint, to: bigint) => {
    calls.push([from, to]);
    if (to - from + 1n > BigInt(maxRange)) throw new Error(`query exceeds max block range ${maxRange}`);
    return Object.entries(hits).filter(([b]) => BigInt(b) >= from && BigInt(b) <= to).map(([, v]) => v);
  };
  return { fetch, calls };
}

describe("eventsInChunks", () => {
  it("pages a range wider than the RPC limit and covers every block exactly once", async () => {
    const { fetch, calls } = fakeRpc(1_000, { 100: "a", 1_500: "b", 2_999: "c" });
    expect(await eventsInChunks(fetch, { from: 0n, to: 2_999n, chunk: 1_000 })).toEqual(["a", "b", "c"]);
    expect(calls).toEqual([[0n, 999n], [1_000n, 1_999n], [2_000n, 2_999n]]);
  });

  it("stops at the first chunk with a match when asked", async () => {
    const { fetch, calls } = fakeRpc(1_000, { 1_200: "x", 2_500: "y" });
    expect(await eventsInChunks(fetch, { from: 0n, to: 9_999n, chunk: 1_000, stopOnFirst: true })).toEqual(["x"]);
    expect(calls.length).toBe(2);
  });

  it("handles an empty or single-block range", async () => {
    const { fetch } = fakeRpc(1_000, { 5: "only" });
    expect(await eventsInChunks(fetch, { from: 5n, to: 5n, chunk: 1_000 })).toEqual(["only"]);
    expect(await eventsInChunks(fetch, { from: 6n, to: 5n, chunk: 1_000 })).toEqual([]);
  });
});
