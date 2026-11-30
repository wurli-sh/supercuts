import {
  domain, noteCommitment, noteNullifier, randomField, spendTag, type BabyJubKey, type NoteOpening, type PoolDomain,
} from "@supercuts-seoul/core";

/** A note we can spend: the public opening plus the spend secret. Stored encrypted in `notes.opening_encrypted`. */
export interface OwnedNote extends NoteOpening {
  spendSecret: bigint;
}
export interface PoolInfo extends PoolDomain {
  asset: string;
}

export function newNote(pool: PoolInfo, owner: BabyJubKey, amount: bigint, spendSecret: bigint = randomField(), salt: bigint = randomField()): OwnedNote {
  if (amount < 0n || amount >= 2n ** 128n) throw new Error("bad note amount");
  return {
    chainId: BigInt(pool.chainId), pool: pool.pool, verifierVersion: BigInt(pool.verifierVersion), asset: pool.asset, amount,
    ownerAx: owner[0], ownerAy: owner[1], spendTag: spendTag(spendSecret), salt, spendSecret,
  };
}
export const commitmentOf = (n: NoteOpening): bigint => noteCommitment(n);
export const nullifierOf = (n: OwnedNote): bigint => noteNullifier(domain(n), n.spendSecret, noteCommitment(n));

/** D-23: the smallest spendable note with value >= amount, or undefined. */
export function selectNoteFor<T extends { amount: bigint }>(notes: T[], amount: bigint): T | undefined {
  return notes.filter((n) => n.amount >= amount).sort((a, b) => (a.amount < b.amount ? -1 : a.amount > b.amount ? 1 : 0))[0];
}

/**
 * D-22/D-24: split a note's value greedily into fixed amounts no smaller than minPiece.
 * Returns the withdraw pieces in order and the amount that stays private.
 */
export function planWithdrawals(noteValue: bigint, fixedAmounts: readonly bigint[], minPiece: bigint): { pieces: bigint[]; remainder: bigint } {
  const usable = [...fixedAmounts].filter((f) => f >= minPiece).sort((a, b) => (a > b ? -1 : 1));
  const pieces: bigint[] = [];
  let left = noteValue;
  for (const f of usable) while (left >= f) { pieces.push(f); left -= f; }
  return { pieces, remainder: left };
}
