// Pre-funding (D-28, D-30): deposit note -> vault address -> fund the vault (HSP or EIP-3009) -> claimDeposit.
// Every step is journaled first; recovery observes (HSP flow, vault balance, insertedCommitments) instead of re-sending.
import type { Hex } from "viem";
import { isFixedAmount, noteCommitment } from "@supercuts-seoul/core";
import { buildDepositInput, NoteWallet, type OwnedNote } from "@supercuts-seoul/shielded";
import { eventsInChunks, signAuthorization, supercutsShieldedPoolAbi, syncTree, waitFor } from "@supercuts-seoul/evm";
import { resolveToken } from "@supercuts-seoul/hsp";
import { authorizationToJson, RelayerError } from "./relayer-api.ts";
import { sleep, type Ctx } from "./context.ts";
import { notePublicKey } from "./context.ts";

export interface FundResult { commitment: string; amount: bigint; vault: Hex; fundingTx?: Hex; claimTx: Hex; leafIndex: number; flowId?: string; rail: string }
interface FundPayload { commitment: string; vault: Hex; amount: string; rail: "hsp" | "eip3009"; dealId?: string }

export function wallet(ctx: Ctx): NoteWallet {
  return new NoteWallet(ctx.store, ctx.pool(), notePublicKey(ctx.d.keys));
}

export async function prefund(ctx: Ctx, amount: bigint, dealId?: string): Promise<FundResult> {
  if (!isFixedAmount(amount)) throw new Error(`deposit amount must be a fixed amount (D-22)`);
  const w = wallet(ctx);
  const note = w.createNote(amount);
  const commitment = noteCommitment(note);
  const vault = await ctx.contracts.depositAddress(commitment, amount);
  // The note is recorded before any money moves, so a crash cannot lose it.
  await w.addPending(note, dealId);
  const opRef = `fund:${commitment}`;
  await ctx.store.journal(opRef, "fund", dealId ?? null, { commitment: commitment.toString(), vault, amount: amount.toString(), rail: ctx.rail, dealId } satisfies FundPayload);
  ctx.crash("after-journal:fund");
  return runFunding(ctx, opRef);
}

/** Runs or resumes a journaled funding op. */
export async function runFunding(ctx: Ctx, opRef: string): Promise<FundResult> {
  const op = await ctx.store.getOp(opRef);
  if (!op) throw new Error(`no op ${opRef}`);
  const p = op.payload as FundPayload;
  const amount = BigInt(p.amount);
  const result = (op.result ?? {}) as { flowId?: string; paymentRequestId?: string; fundingTx?: Hex; authorization?: unknown; signature?: Hex; submitted?: boolean };
  const t0 = Date.now();
  if ((await ctx.contracts.inserted(BigInt(p.commitment))) === false && (await ctx.contracts.balanceOf(p.vault)) < amount) {
    if (p.rail === "hsp") await fundByHsp(ctx, opRef, p, result);
    else await fundByEip3009(ctx, opRef, p, result);
    // the settled-for-us condition is on chain: the vault holds the amount (D-30)
    const deadline = Date.now() + 180_000;
    while ((await ctx.contracts.balanceOf(p.vault)) < amount) {
      if (Date.now() > deadline) throw new Error("vault not funded in time; op stays pending (run recover)");
      await sleep(ctx.pollMs);
    }
  }
  ctx.d.onTiming?.({ step: "funding", ms: Date.now() - t0 });
  const claim = await claimDeposit(ctx, p.commitment);
  await ctx.store.updateOp(opRef, { state: "done", result: { ...((await ctx.store.getOp(opRef))!.result ?? {}), claimTx: claim.txHash } });
  const after = (await ctx.store.getOp(opRef))!.result as typeof result;
  return { commitment: p.commitment, amount, vault: p.vault, fundingTx: after.fundingTx, claimTx: claim.txHash, leafIndex: claim.leafIndex, flowId: after.flowId, rail: p.rail };
}

async function fundByEip3009(ctx: Ctx, opRef: string, p: FundPayload, r: { authorization?: unknown; signature?: Hex; fundingTx?: Hex }) {
  let auth = r.authorization as Record<string, string> | undefined;
  let signature = r.signature;
  if (!auth) {
    await requireBalance(ctx, BigInt(p.amount));
    const s = await signAuthorization(ctx.d.pub, ctx.d.deployment.asset, ctx.d.keys.wallet, p.vault, BigInt(p.amount));
    auth = authorizationToJson(s.authorization);
    signature = s.signature;
    await ctx.store.updateOp(opRef, { result: { ...r, authorization: auth, signature } });
  }
  ctx.crash("before-broadcast:fund");
  try {
    const { txHash } = await ctx.d.relayer.eip3009({ authorization: auth, signature: signature!, target: { kind: "vault", commitment: p.commitment, amount: p.amount } });
    await ctx.store.updateOp(opRef, { state: "submitted", txHash, result: { ...r, authorization: auth, signature, fundingTx: txHash } });
  } catch (e) {
    // a replayed nonce means our earlier submit landed: the vault balance decides
    if (!(e instanceof RelayerError) || !/used|nonce/i.test(String(e.body.error))) throw e;
  }
}

async function fundByHsp(ctx: Ctx, opRef: string, p: FundPayload, r: { flowId?: string; paymentRequestId?: string; submitted?: boolean; fundingTx?: Hex }) {
  if (!ctx.d.hsp) throw new Error("hsp rail needs an HSP client (allowlisted machine, D-32)");
  const hsp = await ctx.d.hsp();
  const token = resolveToken(await hsp.chainConfig(), ctx.d.net.chainId);
  if (token.address.toLowerCase() !== ctx.d.deployment.asset.toLowerCase()) throw new Error("HSP token differs from the pool asset");
  const amount = BigInt(p.amount);
  const expect = { payTo: p.vault, amount, token };
  let flowId = r.flowId;
  if (!flowId) {
    const o = await hsp.createOrder({ orderId: `sc-dep-${p.commitment.slice(0, 40)}`, payTo: p.vault, amount, token, description: "Supercuts deposit", expiresAt: new Date(Date.now() + 30 * 60_000) });
    flowId = o.flowId;
    // journal the flow id immediately: no path may create a second order for this op
    await ctx.store.updateOp(opRef, { hspPaymentRequestId: o.paymentRequestId, result: { ...r, flowId, paymentRequestId: o.paymentRequestId } });
    await ctx.store.upsertHspPayment({ flowId, opRef, paymentRequestId: o.paymentRequestId, payTo: p.vault, amount, status: "payment-required" });
    r = { ...r, flowId, paymentRequestId: o.paymentRequestId };
  }
  ctx.crash("after-order:fund");
  if (!r.submitted) {
    // only an unpaid order is paid; a transient query error must not cause a second payment
    const cur = await hsp.query(flowId);
    if (cur.status === "payment-required") {
      await hsp.payOrder(flowId, ctx.d.keys.wallet, expect, {
        onQuote: async (q) => {
          await requireBalance(ctx, BigInt(q.token_total_raw));
          await ctx.store.upsertHspPayment({ flowId: flowId!, opRef, payTo: p.vault, amount, tokenTotalRaw: q.token_total_raw, status: "payment-prepared" });
        },
        onSubmit: async () => ctx.store.updateOp(opRef, { state: "submitted", result: { ...r, submitted: true } }),
      });
    }
    r = { ...r, submitted: true };
  }
  const s = await hsp.poll(flowId, {
    timeoutMs: 180_000,
    until: async () => (await ctx.contracts.balanceOf(p.vault)) >= amount,
    onStatus: async (st) => ctx.store.upsertHspPayment({ flowId: flowId!, opRef, payTo: p.vault, amount, status: st.status, txHash: st.txHash, attributionVerified: st.attributionVerified }),
  });
  if (s.status === "payment-failed") throw new Error(`HSP payment failed: ${s.reason ?? ""}`);
  await ctx.store.updateOp(opRef, { result: { ...r, fundingTx: s.txHash } });
}

/** Refuses to sign a payment the wallet cannot cover (the HSP quote may add its gas fee, U-10). */
export async function requireBalance(ctx: Ctx, total: bigint): Promise<void> {
  const have = await ctx.contracts.balanceOf(ctx.wallet);
  if (have < total) throw new Error(`insufficient token balance: need ${total}, have ${have}`);
}

/** Proves and relays claimDeposit for a pending own note; idempotent (observes insertedCommitments). */
export async function claimDeposit(ctx: Ctx, commitment: string): Promise<{ txHash: Hex; leafIndex: number }> {
  const w = wallet(ctx);
  const row = await ctx.store.getNote<OwnedNote>(commitment);
  if (!row?.opening) throw new Error("unknown deposit note");
  const opRef = `claim:${commitment}`;
  let op = await ctx.store.getOp(opRef);
  if (!op) {
    const proof = await ctx.timed("prove-deposit", () => ctx.prover.prove("deposit", buildDepositInput(row.opening!)));
    op = await ctx.store.journal(opRef, "claim", row.dealId, { proof });
  }
  ctx.crash("after-journal:claim");
  let txHash = op.txHash as Hex | null;
  if (!(await ctx.contracts.inserted(BigInt(commitment)))) {
    if (!txHash) {
      const proof = op.payload as { proof: Parameters<typeof ctx.d.relayer.claim>[0] };
      for (let i = 0; ; i++) {
        try {
          txHash = (await ctx.d.relayer.claim(proof.proof)).txHash;
          break;
        } catch (e) {
          if (e instanceof RelayerError && e.status === 409 && i < 60) { await sleep(ctx.pollMs); continue; } // underfunded: keep polling
          throw e;
        }
      }
      await ctx.store.updateOp(opRef, { state: "submitted", txHash });
      ctx.crash("after-broadcast:claim");
    }
    await waitFor(ctx.d.pub, txHash!, { blocks: 1 }, { pollMs: ctx.pollMs });
  }
  if (!txHash) {
    // claimed by someone else, or our earlier submit landed before we recorded it: find the claim on chain
    const logs = await eventsInChunks((fromBlock, toBlock) => ctx.d.pub.getContractEvents({ address: ctx.d.deployment.pool, abi: supercutsShieldedPoolAbi, eventName: "DepositClaimed", args: { commitment: BigInt(commitment) }, fromBlock, toBlock }),
      { from: BigInt(ctx.d.deployment.deployedAtOrBeforeBlock), to: await ctx.d.pub.getBlockNumber(), chunk: ctx.d.net.logChunk, stopOnFirst: true });
    txHash = (logs[0]?.transactionHash ?? null) as Hex | null;
  }
  await syncTree(ctx.store, ctx.contracts, { chunk: ctx.d.net.logChunk });
  const leaf = await ctx.store.findLeaf(ctx.d.deployment.pool, commitment);
  if (!leaf) throw new Error("claimed note not found in the tree");
  await w.markInserted(commitment, leaf.leafIndex);
  await ctx.store.updateOp(opRef, { state: "done", txHash: txHash ?? undefined });
  return { txHash: (txHash ?? "0x") as Hex, leafIndex: leaf.leafIndex };
}
