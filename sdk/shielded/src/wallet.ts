// Note wallet over the store's `notes` table (own notes: pending-insert -> spendable -> reserved -> spent).
import { noteCommitment, type BabyJubKey } from "@supercuts-seoul/core";
import type { NoteRow, Store } from "@supercuts-seoul/store";
import { newNote, nullifierOf, type OwnedNote, type PoolInfo } from "./notes.ts";

export interface SpendableNote { commitment: string; leafIndex: number; note: OwnedNote; status: NoteRow["status"]; reservedBy: string | null }

export class NoteWallet {
  readonly store: Store;
  readonly pool: PoolInfo;
  readonly owner: BabyJubKey;
  constructor(store: Store, pool: PoolInfo, owner: BabyJubKey) {
    this.store = store;
    this.pool = pool;
    this.owner = owner;
  }
  createNote(amount: bigint): OwnedNote {
    return newNote(this.pool, this.owner, amount);
  }
  /** Records a note before the transaction that inserts it is sent, so a crash cannot lose it. */
  async addPending(note: OwnedNote, dealId?: string): Promise<string> {
    const commitment = noteCommitment(note).toString();
    await this.store.insertNote({ commitment, kind: "own", status: "pending-insert", opening: note, dealId });
    return commitment;
  }
  async markInserted(commitment: string, leafIndex: number): Promise<void> {
    await this.store.updateNote(commitment, { status: "spendable", leafIndex });
  }
  async listSpendable(includeReservedBy?: string): Promise<SpendableNote[]> {
    const rows = await this.store.listNotes<OwnedNote>(["spendable", "reserved"]);
    // A store can hold several keys' notes (one owner home for many hosted sellers): only this key's, on this pool.
    const ours = (n: OwnedNote | null | undefined) => !!n && BigInt(n.ownerAx) === BigInt(this.owner[0]) && BigInt(n.ownerAy) === BigInt(this.owner[1])
      && BigInt(n.pool) === BigInt(this.pool.pool) && BigInt(n.chainId) === BigInt(this.pool.chainId);
    return rows
      .filter((r) => r.kind === "own" && r.leafIndex !== null && ours(r.opening) && (r.status === "spendable" || (includeReservedBy && r.reservedBy === includeReservedBy)))
      .map((r) => ({ commitment: r.commitment, leafIndex: r.leafIndex!, note: r.opening!, status: r.status, reservedBy: r.reservedBy }));
  }
  async balance(): Promise<bigint> {
    return (await this.listSpendable()).reduce((s, n) => s + n.note.amount, 0n);
  }
  reserve(commitment: string, opRef: string): Promise<boolean> {
    return this.store.reserveNote(commitment, opRef);
  }
  async release(commitment: string): Promise<void> {
    await this.store.updateNote(commitment, { status: "spendable", reservedBy: null });
  }
  async markSpent(commitment: string): Promise<void> {
    const row = await this.store.getNote<OwnedNote>(commitment);
    if (!row?.opening) throw new Error("unknown note");
    await this.store.updateNote(commitment, { status: "spent", spentNullifier: nullifierOf(row.opening).toString() });
  }
  /** Imports a note someone else created for us; it must already be in the synced tree. */
  async importReceived(note: OwnedNote): Promise<SpendableNote> {
    const commitment = noteCommitment(note).toString();
    const leaf = await this.store.findLeaf(this.pool.pool, commitment);
    if (!leaf) throw new Error("note not in tree_leaves (sync first)");
    await this.store.insertNote({ commitment, kind: "own", status: "spendable", opening: note, leafIndex: leaf.leafIndex });
    await this.store.updateNote(commitment, { leafIndex: leaf.leafIndex });
    return { commitment, leafIndex: leaf.leafIndex, note, status: "spendable", reservedBy: null };
  }
}
