// The pool's tree: depth 20, Poseidon(2) nodes, zero leaf = 0 (same as SupercutsShieldedPool and the circuits).
import { poseidon } from "@supercuts-seoul/core";

export const TREE_DEPTH = 20;
let zeros: bigint[] | undefined;
export function zeroHashes(): bigint[] {
  if (!zeros) {
    zeros = [0n];
    for (let l = 0; l < TREE_DEPTH; l++) zeros.push(poseidon([zeros[l], zeros[l]]));
  }
  return zeros;
}

export class MerkleTree {
  readonly layers: bigint[][];
  constructor(leaves: bigint[]) {
    const z = zeroHashes();
    this.layers = [leaves.slice()];
    for (let l = 0; l < TREE_DEPTH; l++) {
      const cur = this.layers[l];
      const next: bigint[] = [];
      for (let i = 0; i < cur.length; i += 2) next.push(poseidon([cur[i], i + 1 < cur.length ? cur[i + 1] : z[l]]));
      this.layers.push(next);
    }
  }
  get size(): number {
    return this.layers[0].length;
  }
  get root(): bigint {
    return this.layers[TREE_DEPTH][0] ?? zeroHashes()[TREE_DEPTH];
  }
  /** Root after the first n leaves (used to check each NoteInserted event's root). */
  static rootOf(leaves: bigint[]): bigint {
    return new MerkleTree(leaves).root;
  }
  path(index: number): { pathElements: bigint[]; pathIndices: bigint[]; root: bigint } {
    if (index < 0 || index >= this.size) throw new Error(`leaf ${index} not in tree of ${this.size}`);
    const z = zeroHashes();
    const pathElements: bigint[] = [];
    const pathIndices: bigint[] = [];
    let i = index;
    for (let l = 0; l < TREE_DEPTH; l++) {
      const sib = i ^ 1;
      pathElements.push(sib < this.layers[l].length ? this.layers[l][sib] : z[l]);
      pathIndices.push(BigInt(i & 1));
      i >>= 1;
    }
    return { pathElements, pathIndices, root: this.root };
  }
}
