import { decodeEventLog, type Hex, type Log } from "viem";
import { ACTIVITY_ABI } from "./abi";

/** Pure decoding and aggregation for the explorer. No network access here, so it is unit-tested against fixture logs. */

/** `time`: block time in unix seconds, from the log's `blockTimestamp` (HSK RPCs send it; viem passes it through raw). Null when the RPC omits it. */
type Base = { block: bigint; logIndex: number; tx: Hex; time: number | null };

/**
 * How the money for a deposit or public settlement reached the chain. `hsp`: HSP's gateway sent the funding transfer;
 * `direct`: anyone else did (a direct EIP-3009 run). `fundingTx` is that transfer. Absent until resolved (lib/rails.ts).
 */
export type Funding = { via?: "hsp" | "direct"; fundingTx?: Hex };

export type ActivityEvent =
  | (Base & { kind: "noteInserted"; index: bigint; commitment: bigint })
  | (Base & { kind: "dealTransferred"; dealCommitment: bigint; dealNullifier: bigint; inputNullifier: bigint })
  | (Base & { kind: "noteWithdrawn"; nullifier: bigint; recipient: Hex; amount: bigint })
  | (Base & Funding & { kind: "depositClaimed"; commitment: bigint; amount: bigint; vault: Hex })
  | (Base & { kind: "registered"; wallet: Hex; handle: string })
  | (Base & Funding & { kind: "publicSettlement"; from: Hex; to: Hex; amount: bigint; dealCommitment: bigint });

export type ActivityKind = ActivityEvent["kind"];

export type Summary = {
  counts: { notes: number; deals: number; withdrawals: number; deposits: number; agents: number; publicSettlements: number; viaHsp: number };
  depositVolume: bigint;
  publicVolume: bigint;
  shielded: Extract<ActivityEvent, { kind: "dealTransferred" }>[];
  public: Extract<ActivityEvent, { kind: "publicSettlement" }>[];
  feed: ActivityEvent[];
  lastBlock: bigint | null;
};

/** Inclusive [from, to] block ranges of at most `size` blocks. RPCs cap getLogs ranges (HSK testnet: about 5k blocks). */
export function chunkRanges(from: bigint, to: bigint, size: bigint): [bigint, bigint][] {
  const out: [bigint, bigint][] = [];
  for (let a = from; a <= to; a += size) {
    const b = a + size - 1n;
    out.push([a, b < to ? b : to]);
  }
  return out;
}

/** Decodes the events the explorer shows. Anything else from the two contracts (tiers, policies, keys) is skipped. */
export function decodeActivity(logs: readonly Log[]): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const l of logs) {
    if (l.blockNumber === null || l.logIndex === null || l.transactionHash === null) continue;
    let d: ReturnType<typeof decodeEventLog<typeof ACTIVITY_ABI>>;
    try {
      d = decodeEventLog({ abi: ACTIVITY_ABI, data: l.data, topics: l.topics });
    } catch {
      continue;
    }
    const ts = (l as Log & { blockTimestamp?: Hex | bigint | null }).blockTimestamp;
    const base: Base = { block: l.blockNumber, logIndex: l.logIndex, tx: l.transactionHash, time: ts == null ? null : Number(BigInt(ts)) };
    switch (d.eventName) {
      case "NoteInserted":
        out.push({ ...base, kind: "noteInserted", index: d.args.index, commitment: d.args.commitment });
        break;
      case "DealTransferred":
        out.push({ ...base, kind: "dealTransferred", dealCommitment: d.args.dealCommitment, dealNullifier: d.args.dealNullifier, inputNullifier: d.args.inputNullifier });
        break;
      case "NoteWithdrawn":
        out.push({ ...base, kind: "noteWithdrawn", nullifier: d.args.nullifier, recipient: d.args.recipient, amount: d.args.amount });
        break;
      case "DepositClaimed":
        out.push({ ...base, kind: "depositClaimed", commitment: d.args.commitment, amount: d.args.amount, vault: d.args.vault });
        break;
      case "Registered":
        out.push({ ...base, kind: "registered", wallet: d.args.wallet, handle: d.args.handle });
        break;
      case "PublicSettlement":
        out.push({ ...base, kind: "publicSettlement", from: d.args.from, to: d.args.to, amount: d.args.amount, dealCommitment: d.args.dealCommitment });
        break;
    }
  }
  return out;
}

const newestFirst = (a: ActivityEvent, b: ActivityEvent) => (a.block === b.block ? b.logIndex - a.logIndex : a.block > b.block ? -1 : 1);

export function summarize(events: readonly ActivityEvent[], { feedSize = 25, tableSize = 10 }: { feedSize?: number; tableSize?: number } = {}): Summary {
  const sorted = [...events].sort(newestFirst);
  const of = <K extends ActivityKind>(k: K) => sorted.filter((e): e is Extract<ActivityEvent, { kind: K }> => e.kind === k);
  const deposits = of("depositClaimed");
  const pub = of("publicSettlement");
  return {
    counts: {
      notes: of("noteInserted").length,
      deals: of("dealTransferred").length,
      withdrawals: of("noteWithdrawn").length,
      deposits: deposits.length,
      agents: of("registered").length,
      publicSettlements: pub.length,
      viaHsp: sorted.filter((e) => "via" in e && e.via === "hsp").length,
    },
    depositVolume: deposits.reduce((s, e) => s + e.amount, 0n),
    publicVolume: pub.reduce((s, e) => s + e.amount, 0n),
    shielded: of("dealTransferred").slice(0, tableSize),
    public: pub.slice(0, tableSize),
    feed: sorted.slice(0, feedSize),
    lastBlock: sorted[0]?.block ?? null,
  };
}

/** 6-decimal base units (USDC) as a string with at least two decimals and no trailing zeros past them. */
export function formatUnits6(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / 1_000_000n;
  let frac = (a % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  if (frac.length < 2) frac = frac.padEnd(2, "0");
  return `${neg ? "-" : ""}${whole.toLocaleString("en-US")}.${frac}`;
}

/** A field element or hash as a short hex string for display. */
export function shortNum(v: bigint | string, head = 6, tail = 4): string {
  const hex = typeof v === "bigint" ? `0x${v.toString(16).padStart(64, "0")}` : v;
  return hex.length > head + tail + 1 ? `${hex.slice(0, head)}…${hex.slice(-tail)}` : hex;
}
