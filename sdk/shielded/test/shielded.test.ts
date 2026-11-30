import { beforeAll, describe, expect, it } from "vitest";
import kat from "../../core/test/fixtures/kat.json" with { type: "json" };
import { agreementFromJson, FIXED_AMOUNTS, initCrypto, noteCommitment, spendTag, type Agreement } from "@supercuts-seoul/core";
import { createStore, newStateKey } from "@supercuts-seoul/store";
import { buildDepositInput, buildTransferInput, buildWithdrawInput, MerkleTree, newNote, NoteWallet, planWithdrawals, selectNoteFor, type OwnedNote } from "../src/index.ts";

const big = (o: Record<string, unknown>) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
const D = kat.inputs.deposit, T = kat.inputs.transfer, W = kat.inputs.withdraw;
let agreement: Agreement;
const pool = { chainId: BigInt(D.chainId), pool: `0x${BigInt(D.contractAddress).toString(16).padStart(40, "0")}`, verifierVersion: 1n, asset: `0x${BigInt(D.asset).toString(16).padStart(40, "0")}` };
let buyer: [bigint, bigint], seller: [bigint, bigint];
beforeAll(async () => {
  await initCrypto();
  agreement = agreementFromJson({ ...kat.agreement, mode: "shielded", buyerWallet: "0x" + "a".repeat(40), sellerWallet: "0x" + "b".repeat(40), serviceId: "s" });
  buyer = agreement.buyerKey; seller = agreement.sellerKey;
});

describe("witness builders reproduce the circuit fixture witnesses", () => {
  it("deposit", () => {
    const a = newNote(pool, buyer, BigInt(D.amount), BigInt(T.inputSpendSecret), BigInt(D.salt));
    expect(big(buildDepositInput(a))).toEqual(D);
  });
  it("transfer and withdraw", () => {
    const a = newNote(pool, buyer, BigInt(T.inputAmount), BigInt(T.inputSpendSecret), BigInt(T.inputSalt));
    const change = newNote(pool, buyer, BigInt(T.changeAmount), BigInt(T.changeSpendSecret), BigInt(T.changeSalt));
    const tree = new MerkleTree([noteCommitment(a)]);
    const sig = (p: string) => ({ R8x: BigInt(T[`${p}R8x` as "buyerR8x"]), R8y: BigInt(T[`${p}R8y` as "buyerR8y"]), S: BigInt(T[`${p}S` as "buyerS"]) });
    const input = buildTransferInput({ agreement, buyerSig: sig("buyer"), sellerSig: sig("seller"), input: a, inputLeafIndex: 0, tree, change });
    expect(big(input)).toEqual(T);

    // the seller's payment note (secret known only to the seller owner)
    const pay: OwnedNote = newNote(pool, seller, BigInt(T.amount), BigInt(W.spendSecret), BigInt(W.salt));
    expect(pay.spendTag).toBe(agreement.recipientSpendTag);
    const tree1 = new MerkleTree([noteCommitment(a), noteCommitment(pay), noteCommitment(change)]);
    const wChange = newNote(pool, seller, BigInt(W.changeAmount), BigInt(W.changeSpendSecret), BigInt(W.changeSalt));
    expect(big(buildWithdrawInput({ note: pay, leafIndex: 1, tree: tree1, amount: BigInt(W.amount), recipient: `0x${BigInt(W.recipient).toString(16)}`, change: wChange }))).toEqual(W);
    expect(() => buildWithdrawInput({ note: pay, leafIndex: 0, tree: tree1, amount: 1n, recipient: "0x1", change: wChange })).toThrow();
    expect(() => buildTransferInput({ agreement, buyerSig: sig("buyer"), sellerSig: sig("seller"), input: a, inputLeafIndex: 0, tree, change: a })).toThrow(/change/);
  });
  it("merkle edge cases", () => {
    const t = new MerkleTree([]);
    expect(() => t.path(0)).toThrow();
    expect(MerkleTree.rootOf([1n, 2n, 3n])).toBe(new MerkleTree([1n, 2n, 3n]).root);
    expect(spendTag(1n)).toBeTypeOf("bigint");
  });
});

const U = 1_000_000n;
describe("note selection (D-23) and withdraw planning (D-22)", () => {
  it.each([
    [[50, 10, 5], 37, 50], [[50, 10, 5], 5, 5], [[50, 10, 5], 51, undefined], [[13, 50], 3.7, 13],
  ])("selectNoteFor(%j, %s) = %s", (vals, amt, want) => {
    const notes = (vals as number[]).map((v) => ({ amount: BigInt(v) * U }));
    expect(selectNoteFor(notes, BigInt(Math.round((amt as number) * 1e6)))?.amount).toBe(want === undefined ? undefined : BigInt(want as number) * U);
  });
  it.each([
    ["37000000", 5, [10, 10, 10, 5], "2000000"],
    ["3700000", 1, [1, 1, 1], "700000"],
    ["150000000", 5, [100, 50], "0"],
    ["4999999", 5, [], "4999999"],
  ])("planWithdrawals(%s, min %s)", (value, min, pieces, rem) => {
    const p = planWithdrawals(BigInt(value), FIXED_AMOUNTS, BigInt(min) * U);
    expect(p.pieces).toEqual((pieces as number[]).map((x) => BigInt(x) * U));
    expect(p.remainder).toBe(BigInt(rem));
  });
});

describe("note wallet", () => {
  it("pending -> spendable -> reserved once -> spent; importReceived needs the leaf", async () => {
    const store = await createStore({ schema: "local", agentId: "b", stateKey: newStateKey() });
    const w = new NoteWallet(store, pool, buyer);
    const n = w.createNote(50n * U);
    const c = await w.addPending(n);
    expect(await w.balance()).toBe(0n);
    await w.markInserted(c, 0);
    expect(await w.balance()).toBe(50n * U);
    const r = await Promise.all([w.reserve(c, "op1"), w.reserve(c, "op2")]);
    expect(r.filter(Boolean).length).toBe(1);
    expect((await w.listSpendable("op1")).length + (await w.listSpendable("op2")).length).toBe(1);
    await w.markSpent(c);
    expect(await w.balance()).toBe(0n);
    const other = w.createNote(5n * U);
    await expect(w.importReceived(other)).rejects.toThrow(/tree_leaves/);
    await store.insertLeaf({ pool: pool.pool, leafIndex: 7, commitment: noteCommitment(other).toString(), root: "0", blockNumber: 1n, blockHash: "0x" });
    expect((await w.importReceived(other)).leafIndex).toBe(7);
    await store.db.close();
  });

  // One owner home holds the notes of several hosted sellers (nova, pixel, ...), each with its own note key. A wallet must
  // only ever see its own key's notes on its own pool, or a withdraw would spend another seller's note (2026-11-27 e2e).
  it("lists only notes of its own key and pool when a store is shared", async () => {
    const store = await createStore({ schema: "local", agentId: "owner", stateKey: newStateKey() });
    const mine = new NoteWallet(store, pool, buyer);
    const theirs = new NoteWallet(store, pool, seller);
    const otherPool = new NoteWallet(store, { ...pool, pool: "0x" + "c".repeat(40) }, buyer);
    const put = async (w: NoteWallet, amount: bigint, leaf: number) => w.markInserted(await w.addPending(w.createNote(amount)), leaf);
    await put(mine, 3n * U, 0);
    await put(theirs, 2n * U, 1);
    await put(otherPool, 1n * U, 2);
    expect((await mine.listSpendable()).map((n) => n.note.amount)).toEqual([3n * U]);
    expect(await theirs.balance()).toBe(2n * U);
    expect(await otherPool.balance()).toBe(1n * U);
    await store.db.close();
  });
});
