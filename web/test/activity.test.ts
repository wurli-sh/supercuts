import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, type Hex, type Log } from "viem";
import { ACTIVITY_ABI } from "../lib/abi";
import { chunkRanges, decodeActivity, formatUnits6, summarize } from "../lib/activity";

const POOL = "0x00000000000000000000000000000000000000aa" as const;
const PASSPORT = "0x00000000000000000000000000000000000000bb" as const;
const ALICE = "0x1111111111111111111111111111111111111111" as const;
const BOB = "0x2222222222222222222222222222222222222222" as const;

let seq = 0;
function log(address: Hex, eventName: (typeof ACTIVITY_ABI)[number]["name"], args: Record<string, unknown>, data: Hex, block: bigint): Log {
  const topics = encodeEventTopics({ abi: ACTIVITY_ABI, eventName, args } as never) as [Hex, ...Hex[]];
  seq += 1;
  return {
    address,
    topics,
    data,
    blockNumber: block,
    logIndex: seq,
    transactionHash: `0x${seq.toString(16).padStart(64, "0")}`,
    blockHash: `0x${"0".repeat(64)}`,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

const u = (types: string, ...values: unknown[]) => encodeAbiParameters(types.split(",").map((t) => ({ type: t })), values as never);

const LOGS: Log[] = [
  log(PASSPORT, "Registered", { wallet: ALICE, owner: BOB }, u("string", "nova"), 10n),
  log(POOL, "DepositClaimed", { commitment: 7n }, u("uint256,address", 50_000_000n, BOB), 11n),
  log(POOL, "NoteInserted", { index: 0n, commitment: 7n }, u("uint256", 99n), 11n),
  log(POOL, "DealTransferred", { dealCommitment: 8n, dealNullifier: 9n, inputNullifier: 10n }, "0x", 12n),
  log(POOL, "NoteInserted", { index: 1n, commitment: 8n }, u("uint256", 100n), 12n),
  log(POOL, "NoteInserted", { index: 2n, commitment: 11n }, u("uint256", 101n), 12n),
  log(PASSPORT, "PublicSettlement", { paymentRef: `0x${"ab".repeat(32)}`, from: ALICE, to: BOB }, u("uint128,uint256", 3_000_000n, 12345n), 13n),
  log(POOL, "NoteWithdrawn", { nullifier: 12n, recipient: ALICE }, u("uint256", 1_000_000n), 14n),
  // A passport event the explorer does not show (TierSet) must be skipped, not crash the page.
  { ...log(PASSPORT, "Registered", { wallet: ALICE, owner: BOB }, u("string", "x"), 15n), topics: [`0x${"12".repeat(32)}`] } as Log,
];

describe("chunkRanges", () => {
  it("splits an inclusive range into fixed-size chunks", () => {
    expect(chunkRanges(100n, 125n, 10n)).toEqual([
      [100n, 109n],
      [110n, 119n],
      [120n, 125n],
    ]);
  });
  it("returns one chunk when the range fits", () => {
    expect(chunkRanges(5n, 5n, 10n)).toEqual([[5n, 5n]]);
  });
  it("returns nothing when from is past to", () => {
    expect(chunkRanges(10n, 9n, 10n)).toEqual([]);
  });
});

describe("decodeActivity", () => {
  const events = decodeActivity(LOGS);
  it("decodes every known event and skips unknown ones", () => {
    expect(events.map((e) => e.kind)).toEqual(["registered", "depositClaimed", "noteInserted", "dealTransferred", "noteInserted", "noteInserted", "publicSettlement", "noteWithdrawn"]);
  });
  it("keeps the public fields of a public settlement", () => {
    const p = events.find((e) => e.kind === "publicSettlement");
    expect(p).toMatchObject({ kind: "publicSettlement", from: ALICE, to: BOB, amount: 3_000_000n, block: 13n });
  });
  it("carries no amount or party on a shielded deal", () => {
    const d = events.find((e) => e.kind === "dealTransferred")!;
    expect(d).toMatchObject({ dealCommitment: 8n, dealNullifier: 9n, inputNullifier: 10n });
    expect(d).not.toHaveProperty("amount");
    expect(d).not.toHaveProperty("to");
  });
  it("reads the block time from an HSK-style raw blockTimestamp, and null when the RPC omits it", () => {
    const [first] = LOGS;
    const withTime = decodeActivity([{ ...first!, blockTimestamp: "0x6b05887e" } as never]);
    expect(withTime[0]!.time).toBe(0x6b05887e);
    expect(events[0]!.time).toBeNull();
  });
});

describe("summarize", () => {
  const s = summarize(decodeActivity(LOGS), { feedSize: 4 });
  it("counts each kind", () => {
    expect(s.counts).toEqual({ notes: 3, deals: 1, withdrawals: 1, deposits: 1, agents: 1, publicSettlements: 1, viaHsp: 0 });
  });
  it("sums public value only", () => {
    expect(s.publicVolume).toBe(3_000_000n);
    expect(s.depositVolume).toBe(50_000_000n);
  });
  it("lists the newest events first, capped at feedSize", () => {
    expect(s.feed.map((e) => e.block)).toEqual([14n, 13n, 12n, 12n]);
  });
  it("splits shielded and public deals for the contrast table", () => {
    expect(s.shielded).toHaveLength(1);
    expect(s.public).toHaveLength(1);
  });
  it("handles an empty chain", () => {
    const e = summarize([]);
    expect(e.counts.notes).toBe(0);
    expect(e.feed).toEqual([]);
    expect(e.lastBlock).toBeNull();
  });
});

describe("formatUnits6", () => {
  it("formats 6-decimal base units with two decimals", () => {
    expect(formatUnits6(3_700_000n)).toBe("3.70");
    expect(formatUnits6(50_000_000n)).toBe("50.00");
    expect(formatUnits6(1n)).toBe("0.000001");
  });
});
