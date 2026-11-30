// Tree sync (P2.4): NoteInserted logs -> tree_leaves, root recomputed after every insert and required to equal the
// event's root. Reorgs: cached leaves at or beyond the chain's nextLeafIndex, or whose block hash is no longer
// canonical, are dropped and re-fetched.
import type { Store } from "@supercuts-seoul/store";
import { MerkleTree } from "@supercuts-seoul/shielded";
import { supercutsShieldedPoolAbi } from "./abi/index.ts";
import type { Contracts } from "./clients.ts";

export interface SyncResult { leaves: number; added: number; rolledBack: number; root: bigint }

export async function syncTree(store: Store, c: Contracts, opts: { chunk?: number; confirmations?: number } = {}): Promise<SyncResult> {
  const pool = c.d.pool.toLowerCase();
  const chunk = BigInt(opts.chunk ?? 1_000);
  let rolledBack = 0;
  const onChain = Number(await c.nextLeafIndex());
  let cached = await store.listLeaves(pool);
  // Reorg checks: more cached than on chain, or the last cached leaf's block is no longer canonical.
  if (cached.length > onChain) { rolledBack += await store.deleteLeavesFrom(pool, onChain); await store.resetNotesFromLeaf(onChain); }
  cached = await store.listLeaves(pool);
  while (cached.length) {
    const last = cached[cached.length - 1];
    const b = await getBlockOrNull(c, last.blockNumber); // RPC errors propagate: only a different/missing block is a reorg
    if (b && b.hash === last.blockHash) break;
    // walk back to the first leaf of that block and drop from there
    const firstOfBlock = cached.findIndex((l) => l.blockNumber === last.blockNumber);
    rolledBack += await store.deleteLeavesFrom(pool, firstOfBlock);
    await store.resetNotesFromLeaf(firstOfBlock);
    cached = cached.slice(0, firstOfBlock);
  }
  const leaves = cached.map((l) => BigInt(l.commitment));
  let tree = new MerkleTree(leaves);
  if (cached.length && tree.root.toString() !== cached[cached.length - 1].root) throw new Error("cached tree root mismatch");
  if (cached.length === onChain) return { leaves: cached.length, added: 0, rolledBack, root: tree.root };

  const latest = (await c.pub.getBlockNumber()) - BigInt(opts.confirmations ?? 0);
  let from = cached.length ? cached[cached.length - 1].blockNumber : BigInt(c.d.deployedAtOrBeforeBlock ?? 0) > 50n ? BigInt(c.d.deployedAtOrBeforeBlock) - 50n : 0n;
  let added = 0;
  while (from <= latest && leaves.length < onChain) {
    const to = from + chunk - 1n > latest ? latest : from + chunk - 1n;
    const logs = await c.pub.getContractEvents({ address: c.d.pool, abi: supercutsShieldedPoolAbi, eventName: "NoteInserted", fromBlock: from, toBlock: to });
    for (const l of logs.sort((a, b) => Number(a.args.index! - b.args.index!))) {
      const index = Number(l.args.index);
      if (index < leaves.length) continue; // already cached (same block re-scanned)
      if (index !== leaves.length) throw new Error(`gap in NoteInserted: expected ${leaves.length}, got ${index}`);
      leaves.push(l.args.commitment!);
      tree = new MerkleTree(leaves);
      if (tree.root !== l.args.root) throw new Error(`root mismatch at leaf ${index}`);
      await store.insertLeaf({ pool, leafIndex: index, commitment: l.args.commitment!.toString(), root: tree.root.toString(), blockNumber: l.blockNumber, blockHash: l.blockHash });
      added++;
    }
    from = to + 1n;
  }
  return { leaves: leaves.length, added, rolledBack, root: tree.root };
}

async function getBlockOrNull(c: Contracts, blockNumber: bigint) {
  try { return await c.pub.getBlock({ blockNumber }); } catch (e) { if ((e as Error).name === "BlockNotFoundError") return null; throw e; }
}

/** Rebuilds the in-memory tree from the cache (after syncTree). */
export async function loadTree(store: Store, pool: string): Promise<MerkleTree> {
  return new MerkleTree((await store.listLeaves(pool)).map((l) => BigInt(l.commitment)));
}
