// Confirmation follower (D-28): waitFor(tx, {blocks: n} | "safe" | "finalized"). Re-checks that the receipt's block
// is still canonical and throws `reorged` otherwise.
import type { Hash, TransactionReceipt } from "viem";
import type { Public } from "./clients.ts";

export type ConfirmLevel = { blocks: number } | "safe" | "finalized";
export class ReorgedError extends Error {
  constructor(hash: string) {
    super(`reorged: ${hash}`);
  }
}

export async function waitFor(pub: Public, hash: Hash, level: ConfirmLevel, opts: { pollMs?: number; timeoutMs?: number; onTick?: () => Promise<void> } = {}): Promise<TransactionReceipt> {
  const poll = opts.pollMs ?? 500;
  const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
  const receipt = await pub.waitForTransactionReceipt({ hash, pollingInterval: poll, timeout: opts.timeoutMs ?? 120_000 });
  if (receipt.status !== "success") throw new Error(`tx ${hash} reverted`);
  for (;;) {
    let deep = false;
    if (typeof level === "object") {
      const head = await pub.getBlockNumber({ cacheTime: 0 });
      deep = head - receipt.blockNumber + 1n >= BigInt(level.blocks);
    } else {
      const tag = await pub.getBlock({ blockTag: level });
      deep = tag.number !== null && tag.number >= receipt.blockNumber;
    }
    const canon = await pub.getBlock({ blockNumber: receipt.blockNumber }).catch((e: Error) => { if (e.name === "BlockNotFoundError") return null; throw e; });
    if (!canon || canon.hash !== receipt.blockHash) throw new ReorgedError(hash);
    if (deep) return receipt;
    if (Date.now() > deadline) throw new Error(`timeout waiting for ${JSON.stringify(level)} on ${hash}`);
    await opts.onTick?.();
    await new Promise((r) => setTimeout(r, poll));
  }
}
