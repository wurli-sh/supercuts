import { encodeAbiParameters, encodeEventTopics, type Hex, type Log } from "viem";
import { ACTIVITY_ABI } from "./abi";

/**
 * Deterministic example logs for the e2e runner (SC_EXPLORER_FIXTURE=1 only). The page labels this mode on screen;
 * it is never used on a deployed site.
 */
export function fixtureLogs(pool: Hex, passport: Hex): Log[] {
  let i = 0;
  const p = (types: string, ...values: unknown[]) => encodeAbiParameters(types.split(",").map((t) => ({ type: t })), values as never);
  const mk = (address: Hex, eventName: string, args: Record<string, unknown>, data: Hex, block: bigint): Log => {
    i += 1;
    return {
      address,
      topics: encodeEventTopics({ abi: ACTIVITY_ABI, eventName, args } as never) as [Hex, ...Hex[]],
      data,
      blockNumber: block,
      // HSK-style raw field: a fixed 2 s block time from 2026-11-25T00:00:00Z, so the fixture stays deterministic.
      blockTimestamp: `0x${(1_795_564_800n + block * 2n).toString(16)}`,
      logIndex: i,
      transactionHash: `0x${(0xf1000 + i).toString(16).padStart(64, "0")}`,
      blockHash: `0x${"0".repeat(64)}`,
      transactionIndex: 0,
      removed: false,
    } as Log;
  };
  const A = "0x1111111111111111111111111111111111111111" as const;
  const B = "0x2222222222222222222222222222222222222222" as const;
  return [
    mk(passport, "Registered", { wallet: A, owner: B }, p("string", "nova"), 100n),
    mk(passport, "Registered", { wallet: B, owner: A }, p("string", "pixel"), 101n),
    mk(pool, "DepositClaimed", { commitment: 0x2b91n }, p("uint256,address", 50_000_000n, B), 110n),
    mk(pool, "NoteInserted", { index: 0n, commitment: 0x2b91n }, p("uint256", 1n), 110n),
    mk(pool, "DealTransferred", { dealCommitment: 0x1f3a9c07n, dealNullifier: 0x7c0en, inputNullifier: 0x51bdn }, "0x", 118n),
    mk(pool, "NoteInserted", { index: 1n, commitment: 0x1f3a9c07n }, p("uint256", 2n), 118n),
    mk(pool, "NoteInserted", { index: 2n, commitment: 0x6c08n }, p("uint256", 3n), 118n),
    mk(passport, "PublicSettlement", { paymentRef: `0x${"ab".repeat(32)}`, from: A, to: B }, p("uint128,uint256", 3_000_000n, 0x9a12n), 125n),
    mk(pool, "NoteWithdrawn", { nullifier: 0x3e77n, recipient: A }, p("uint256", 5_000_000n), 131n),
  ];
}
