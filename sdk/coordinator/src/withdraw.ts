// Seller owner's local withdraw (D-29): fetch received notes from the seller service (owner-signed), rebuild each
// note with the locally stored spend secret, then prove and relay fixed-amount partial withdrawals (D-22, D-24).
import { createHash } from "node:crypto";
import { isAddressEqual, type Address, type Hex, type LocalAccount } from "viem";
import { domain, FIXED_AMOUNTS, noteCommitment, paymentSalt, spendTag, type BabyJubKey } from "@supercuts-seoul/core";
import { buildWithdrawInput, newNote, NoteWallet, nullifierOf, planWithdrawals, type OwnedNote, type Prover, type ProofCalldata } from "@supercuts-seoul/shielded";
import { loadTree, syncTree, waitFor, Contracts, type Deployment, type NetworkConfig, type Public } from "@supercuts-seoul/evm";
import type { Store } from "@supercuts-seoul/store";
import type { RelayerApi } from "./relayer-api.ts";

export interface OwnerChallenge { handle: string; action: string; nonce: string; expiresAt: number; bodySha256: string }
export const ownerMessage = (c: OwnerChallenge): string =>
  `supercuts/v1/owner\n${JSON.stringify({ action: c.action, bodySha256: c.bodySha256, expiresAt: c.expiresAt, handle: c.handle, nonce: c.nonce })}`;
export const bodyDigest = (body: string): string => createHash("sha256").update(body).digest("hex");
/** The signature covers the action and the exact request body, so a captured header cannot carry other tags. */
export async function ownerHeaders(owner: LocalAccount, handle: string, action: string, body = ""): Promise<Record<string, string>> {
  const c: OwnerChallenge = { handle, action, nonce: crypto.randomUUID(), expiresAt: Math.floor(Date.now() / 1000) + 120, bodySha256: bodyDigest(body) };
  return { "x-supercuts-owner": Buffer.from(JSON.stringify({ ...c, signature: await owner.signMessage({ message: ownerMessage(c) }) })).toString("base64url") };
}

export interface WithdrawDeps {
  store: Store; // owner's local database (schema local)
  net: NetworkConfig; deployment: Deployment; pub: Public; relayer: RelayerApi; prover: Prover;
  owner: LocalAccount; sellerUrl: string; handle: string; sellerWallet: Address; sellerNoteKey: BabyJubKey;
  log?: (e: string, d?: Record<string, unknown>) => void; pollMs?: number; chainingBlocks?: number;
}
export interface WithdrawRound { amount: string; txHash: Hex; ms: number }

export async function fetchReceivedNotes(d: Pick<WithdrawDeps, "owner" | "sellerUrl" | "handle">) {
  const r = await fetch(`${d.sellerUrl.replace(/\/$/, "")}/owner/notes`, { headers: await ownerHeaders(d.owner, d.handle, "notes"), signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`owner notes: HTTP ${r.status} ${await r.text()}`);
  return ((await r.json()) as { notes: { commitment: string; amount: string; tagIndex: number; leafIndex: number; settlementNonce: string; dealId: string }[] }).notes;
}

export async function ownerWithdraw(d: WithdrawDeps, opts: { recipient: Address; minPiece: bigint; delayMs?: [number, number] }): Promise<{ rounds: WithdrawRound[]; remainderPrivate: bigint }> {
  if (isAddressEqual(opts.recipient, d.sellerWallet)) throw new Error("payout address must differ from the seller's passport wallet");
  const contracts = new Contracts(d.pub, d.deployment);
  const pool = { chainId: d.net.chainId, pool: d.deployment.pool, verifierVersion: d.deployment.verifierVersion, asset: d.deployment.asset };
  const dom = domain(pool);
  const wallet = new NoteWallet(d.store, pool, d.sellerNoteKey);
  await syncTree(d.store, contracts, { chunk: d.net.logChunk });
  const commitments = new Set((await d.store.listLeaves(pool.pool)).map((leaf) => leaf.commitment));
  // import every received payment note we can rebuild (secret from the local store)
  for (const n of await fetchReceivedNotes(d)) {
    if (!commitments.has(n.commitment)) continue; // older pools can share the same seller service
    if (await d.store.getNote(n.commitment)) continue; // already imported (maybe already spent)
    const secret = await d.store.getSecret(d.handle, n.tagIndex);
    if (secret === null) { d.log?.("missing-secret", { tagIndex: n.tagIndex }); continue; }
    const note: OwnedNote = newNote(pool, d.sellerNoteKey, BigInt(n.amount), secret, paymentSalt(dom, n.settlementNonce));
    if (noteCommitment(note).toString() !== n.commitment || note.spendTag !== spendTag(secret)) throw new Error(`note ${n.commitment} does not match its local secret`);
    if (await contracts.noteConsumed(nullifierOf(note))) { await d.store.insertNote({ commitment: n.commitment, kind: "own", status: "spent", opening: note }); continue; }
    await wallet.importReceived(note);
  }
  const rounds: WithdrawRound[] = [];
  // resume half-done rounds first: a journaled withdraw is relayed (or observed) and its change note promoted
  for (const op of await d.store.listOps(["pending", "submitted"])) {
    if (op.kind !== "withdraw") continue;
    const p = op.payload as { proof: ProofCalldata; note: string; change: string };
    const note = (await d.store.getNote<OwnedNote>(p.note))!.opening!;
    if (BigInt(note.pool) !== BigInt(pool.pool) || BigInt(note.chainId) !== BigInt(pool.chainId)
      || BigInt(note.ownerAx) !== BigInt(d.sellerNoteKey[0]) || BigInt(note.ownerAy) !== BigInt(d.sellerNoteKey[1])) continue;
    let txHash = op.txHash as Hex | null;
    if (!txHash && !(await contracts.noteConsumed(nullifierOf(note)))) {
      txHash = (await d.relayer.withdraw(p.proof)).txHash;
      await d.store.updateOp(op.opRef, { state: "submitted", txHash });
    }
    if (txHash) await waitFor(d.pub, txHash, { blocks: d.chainingBlocks ?? 2 }, { pollMs: d.pollMs ?? 500 });
    await wallet.markSpent(p.note);
    await syncTree(d.store, contracts, { chunk: d.net.logChunk });
    const leaf = await d.store.findLeaf(d.deployment.pool, p.change);
    if (leaf) await wallet.markInserted(p.change, leaf.leafIndex);
    await d.store.updateOp(op.opRef, { state: "done" });
    rounds.push({ amount: String(op.result?.amount ?? "resumed"), txHash: (txHash ?? "0x") as Hex, ms: 0 });
  }
  // a crash between reserve and journal leaves a note reserved with no op: release it (its pending change was never used)
  for (const n of await d.store.listNotes<OwnedNote>(["reserved"])) {
    if (n.reservedBy?.startsWith("withdraw:") && !(await d.store.getOp(n.reservedBy))) await wallet.release(n.commitment);
  }
  let remainder = 0n;
  for (const start of await wallet.listSpendable()) {
    let cur = start;
    const plan = planWithdrawals(cur.note.amount, FIXED_AMOUNTS, opts.minPiece);
    remainder += plan.remainder;
    for (const piece of plan.pieces) {
      const t0 = Date.now();
      const opRef = `withdraw:${nullifierOf(cur.note)}`;
      let op = await d.store.getOp(opRef);
      let change: OwnedNote;
      if (!op) {
        if (!(await wallet.reserve(cur.commitment, opRef))) throw new Error("note reserved elsewhere");
        change = wallet.createNote(cur.note.amount - piece);
        const changeCommitment = await wallet.addPending(change); // recorded before the proof is submitted (D-24)
        await syncTree(d.store, contracts, { chunk: d.net.logChunk });
        const tree = await loadTree(d.store, d.deployment.pool);
        const proof = await d.prover.prove("withdraw", buildWithdrawInput({ note: cur.note, leafIndex: cur.leafIndex, tree, amount: piece, recipient: opts.recipient, change }));
        op = await d.store.journal(opRef, "withdraw", null, { proof, note: cur.commitment, change: changeCommitment });
        await d.store.updateOp(opRef, { result: { amount: piece.toString() } });
      }
      const p = op.payload as { proof: ProofCalldata; note: string; change: string };
      change = (await d.store.getNote<OwnedNote>(p.change))!.opening!;
      let txHash = op.txHash as Hex | null;
      if (!txHash && !(await contracts.noteConsumed(nullifierOf(cur.note)))) {
        txHash = (await d.relayer.withdraw(p.proof)).txHash;
        await d.store.updateOp(opRef, { state: "submitted", txHash });
      }
      if (txHash) await waitFor(d.pub, txHash, { blocks: d.chainingBlocks ?? 2 }, { pollMs: d.pollMs ?? 500 });
      await wallet.markSpent(p.note);
      await syncTree(d.store, contracts, { chunk: d.net.logChunk });
      const leaf = await d.store.findLeaf(d.deployment.pool, p.change);
      if (!leaf) throw new Error("withdraw change note not in the tree");
      await wallet.markInserted(p.change, leaf.leafIndex);
      await d.store.updateOp(opRef, { state: "done" });
      rounds.push({ amount: piece.toString(), txHash: (txHash ?? "0x") as Hex, ms: Date.now() - t0 });
      cur = { commitment: p.change, leafIndex: leaf.leafIndex, note: change, status: "spendable", reservedBy: null };
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs![0] + Math.random() * (opts.delayMs![1] - opts.delayMs![0])));
    }
  }
  return { rounds, remainderPrivate: remainder };
}

/** Owner-side tag generation: secrets stay in the local store, only Poseidon(2006, secret) tags are returned for upload. */
export async function generateTags(store: Store, handle: string, count: number): Promise<{ index: number; tag: string }[]> {
  const { randomField } = await import("@supercuts-seoul/core");
  const start = (await store.maxSecretIndex(handle)) + 1;
  const out = [];
  for (let i = start; i < start + count; i++) {
    const secret = randomField();
    await store.insertSecret(handle, i, secret);
    out.push({ index: i, tag: spendTag(secret).toString() });
  }
  return out;
}
export async function uploadTags(owner: LocalAccount, sellerUrl: string, handle: string, tags: { index: number; tag: string }[]): Promise<{ added: number; unused: number }> {
  const body = JSON.stringify({ tags });
  const r = await fetch(`${sellerUrl.replace(/\/$/, "")}/owner/tags`, { method: "POST", headers: { "content-type": "application/json", ...(await ownerHeaders(owner, handle, "tags", body)) }, body, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`upload tags: HTTP ${r.status} ${await r.text()}`);
  return (await r.json()) as { added: number; unused: number };
}
