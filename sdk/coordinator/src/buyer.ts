// Buyer-side deal state machine (P2.6):
// draft -> negotiating -> agreed -> funding/funded -> settling -> settled -> delivered -> closed
//                                   \-> (public) paying -> paid -/
import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import {
  agreementFromJson, agreementToJson, canonicalJson, dealCommitment, dealNullifier, MAX_NOTE, randomU128, signAgreement,
  smallestFixedAtLeast, validateAgreement, verifyAgreementSignature, type Agreement, type PaymentMode,
} from "@supercuts-seoul/core";
import { buildTransferInput, selectNoteFor, type OwnedNote, type ProofCalldata, type SpendableNote } from "@supercuts-seoul/shielded";
import { erc20Abi, eventsInChunks, loadTree, signAuthorization, supercutsShieldedPoolAbi, syncTree, waitFor } from "@supercuts-seoul/evm";
import { resolveToken } from "@supercuts-seoul/hsp";
import {
  A2AClient, envelopeHash, openEnvelopeWithKey, sealEnvelopeWithKey, sigFromJson, sigToJson, ZERO_HASH, assertMessage,
  type AgentCard, type Envelope, type Message,
} from "@supercuts-seoul/transport";
import type { DealRow } from "@supercuts-seoul/store";
import { decideBuyer, policyFromChain, type Decision } from "./policy.ts";
import { authorizationToJson, RelayerError } from "./relayer-api.ts";
import { notePublicKey, sleep, type Ctx } from "./context.ts";
import { prefund, requireBalance, wallet } from "./funding.ts";

/** SSRF guard: a passport endpoint is attacker-chosen. Require https, no userinfo, and a public address (local chain excepted). */
export async function assertPublicEndpoint(url: string, allowLocal: boolean): Promise<void> {
  const u = new URL(url);
  if (u.username || u.password) throw new Error("seller endpoint must not carry credentials");
  if (allowLocal && (u.hostname === "127.0.0.1" || u.hostname === "localhost") && u.protocol === "http:") return;
  if (u.protocol !== "https:") throw new Error("seller endpoint must be https");
  const { lookup } = await import("node:dns/promises");
  const addrs = await lookup(u.hostname, { all: true });
  const bad = (ip: string) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || /^(::1|::|f[cd]|fe80:|::ffff:(10|127|169\.254|192\.168)\.)/i.test(ip);
  if (!allowLocal && addrs.some((a) => bad(a.address))) throw new Error("seller endpoint resolves to a private address; refusing");
}

const authorizationUsedAbi = [{ type: "event", name: "AuthorizationUsed", inputs: [{ name: "authorizer", type: "address", indexed: true }, { name: "nonce", type: "bytes32", indexed: true }] }] as const;

export interface BuyerTerms {
  sellerWallet: Address; sellerHandle: string; endpoint: string; card: AgentCard;
  serviceId?: string; last?: { from: "buyer" | "seller"; type: string; amount?: string; mode?: PaymentMode; expiry?: string; revision?: number; reason?: string };
  agreement?: Record<string, unknown>; sellerSig?: { R8x: string; R8y: string; S: string }; buyerSig?: { R8x: string; R8y: string; S: string };
  approved?: boolean; agreedAt?: number; pendingDecision?: string; pendingAccept?: Extract<Message, { type: "accept" }>;
  settlement?: { kind: "shielded" | "hsp" | "eip3009"; txHash: Hex; blockNumber?: number; flowId?: string; paymentRequestId?: string; inlineFunding?: boolean };
  delivery?: unknown;
}
export interface DealStatus { dealId: string; state: string; mode: string | null; seller: string; last?: BuyerTerms["last"]; amount?: string; settlement?: BuyerTerms["settlement"]; delivery?: unknown; reason?: string | null; note?: string }

export class BuyerCoordinator {
  readonly ctx: Ctx;
  constructor(ctx: Ctx) {
    this.ctx = ctx;
  }
  private get store() { return this.ctx.store; }

  // ---------------- discovery ----------------
  async findAgents(): Promise<{ handle: string; wallet: Address; tier: number; endpoint: string }[]> {
    const out = [];
    for (const r of await this.ctx.contracts.registeredWallets(this.ctx.d.net.logChunk)) {
      const p = await this.ctx.passport(r.wallet);
      if (p && p.endpoint) out.push({ handle: p.handle, wallet: r.wallet, tier: p.tier, endpoint: p.endpoint });
    }
    return out;
  }
  async getPassport(handleOrWallet: string) {
    const wallet = /^0x[0-9a-fA-F]{40}$/.test(handleOrWallet) ? getAddress(handleOrWallet) : await this.ctx.contracts.resolve(handleOrWallet);
    const p = await this.ctx.passport(wallet);
    if (!p) throw new Error(`no passport for ${handleOrWallet}`);
    const policy = policyFromChain(await this.ctx.contracts.policyOf(wallet));
    return { ...p, policy };
  }

  // ---------------- negotiation ----------------
  /** Reads the seller's passport, fetches its agent card and refuses on any key mismatch (D-21). */
  async openNegotiation(seller: string): Promise<{ dealId: string; services: AgentCard["services"]; modes: AgentCard["modes"] }> {
    const p = await this.getPassport(seller);
    if (!p.endpoint) throw new Error("seller has no endpoint");
    await assertPublicEndpoint(p.endpoint, this.ctx.d.net.chainId === 31337);
    const card = await new A2AClient(p.endpoint).card();
    if (!isAddressEqual(card.wallet, p.wallet) || card.transportKey.toLowerCase() !== p.transportKey.toLowerCase() || card.noteKey[0] !== p.noteKey[0].toString() || card.noteKey[1] !== p.noteKey[1].toString())
      throw new Error("agent card keys differ from the passport; refusing");
    if (card.chainId !== this.ctx.d.net.chainId || !isAddressEqual(card.pool, this.ctx.d.deployment.pool)) throw new Error("seller is on another pool");
    const dealId = randomU128().toString();
    const terms: BuyerTerms = { sellerWallet: p.wallet, sellerHandle: p.handle, endpoint: p.endpoint, card };
    await this.store.insertDeal({ dealId, role: "buyer", state: "draft", counterparty: p.wallet, terms });
    return { dealId, services: card.services, modes: card.modes };
  }

  private async deal(dealId: string): Promise<{ row: DealRow; t: BuyerTerms }> {
    const row = await this.store.getDeal(dealId);
    if (!row) throw new Error(`unknown deal ${dealId}`);
    return { row, t: row.terms as unknown as BuyerTerms };
  }
  private async save(dealId: string, t: BuyerTerms, patch: Parameters<Ctx["store"]["updateDeal"]>[1] = {}) {
    await this.store.updateDeal(dealId, { ...patch, terms: t });
  }

  /** Daily total: every deal this buyer agreed in the last 24 h (settled or not), by agreement time. */
  private async spentToday(exceptDealId?: string): Promise<bigint> {
    const since = Date.now() / 1000 - 86_400;
    let total = 0n;
    for (const d of await this.store.listDeals()) {
      const t = d.terms as unknown as BuyerTerms;
      if (d.role !== "buyer" || d.dealId === exceptDealId || !t?.agreement || !t.agreedAt || t.agreedAt < since || d.state === "failed" || d.state === "rejected") continue;
      total += BigInt(String(t.agreement.amount));
    }
    return total;
  }
  async decide(dealId: string, amount: bigint, mode: PaymentMode): Promise<Decision> {
    const { t } = await this.deal(dealId);
    const me = await this.getPassport(this.ctx.wallet);
    const seller = await this.getPassport(t.sellerWallet);
    return decideBuyer({ self: { tier: me.tier, policy: me.policy }, seller: { tier: seller.tier, policy: seller.policy }, amount, mode, spentToday: await this.spentToday(dealId), approved: t.approved });
  }

  /** Seals, records, sends one envelope and records the seller's reply (direct buyer -> seller HTTP, D-21). */
  private async exchange(dealId: string, body: Message, opts: { pollTimeoutMs?: number } = {}): Promise<{ reply: Message; replyEnvelope: Envelope; sent: Envelope }> {
    const { t } = await this.deal(dealId);
    const tr = await this.store.listTranscript(dealId);
    const last = tr.at(-1);
    let envelope: Envelope;
    let hash: Hex;
    if (last?.direction === "out") {
      // our previous envelope got no recorded reply (seller asleep, timeout): resend it unchanged so seq stays in sync
      const pending = (last.body as { body: Message }).body;
      if (pending.type !== body.type) throw new Error(`previous ${pending.type} is still unanswered; retry that first`);
      envelope = last.envelope as unknown as Envelope;
      hash = last.hash as Hex;
      body = pending;
    } else {
      const seq = tr.length + 1;
      const prevHash = (last?.hash as Hex | undefined) ?? ZERO_HASH;
      const sealed = await sealEnvelopeWithKey({ wallet: this.ctx.d.keys.wallet, dealId, seq, prevHash, recipient: t.sellerWallet, recipientTransportKey: t.card.transportKey, body });
      envelope = sealed.envelope;
      hash = envelopeHash(envelope);
      await this.store.appendEnvelope(dealId, seq, "out", envelope, { body, key: sealed.key }, hash, prevHash);
    }
    const seq = envelope.seq;
    const client = new A2AClient(t.endpoint);
    let res = await client.send(envelope);
    if (res.status === 202) res = await client.poll((res as { poll: string }).poll, { timeoutMs: opts.pollTimeoutMs ?? 180_000, intervalMs: this.ctx.pollMs });
    if (res.status !== 200) throw new Error(`seller: ${(res as { error?: string }).error ?? res.status}`);
    const reply = (res as { envelope: Envelope }).envelope;
    if (reply.seq !== seq + 1 || reply.prevHash !== hash || !isAddressEqual(reply.sender, t.sellerWallet) || reply.dealId !== dealId) throw new Error("seller reply breaks the transcript");
    const opened = await openEnvelopeWithKey<Message>(reply, { wallet: this.ctx.wallet, transport: this.ctx.d.keys.transport });
    assertMessage(opened.body);
    await this.store.appendEnvelope(dealId, seq + 1, "in", reply, { body: opened.body, key: opened.key }, envelopeHash(reply), hash);
    return { reply: opened.body, replyEnvelope: reply, sent: envelope };
  }

  private recordReply(t: BuyerTerms, m: Message): void {
    if (m.type === "counter") t.last = { from: "seller", type: "counter", amount: m.amount, mode: m.mode, expiry: m.expiry, revision: m.revision };
    else if (m.type === "reject") t.last = { from: "seller", type: "reject", reason: m.reason };
    else if (m.type === "accept") t.last = { ...(t.last ?? { from: "seller", type: "accept" }), from: "seller", type: "accept", revision: m.revision };
  }

  /** propose_offer. Checks the buyer policy first (tier, mode, limits); refused offers never leave the machine. */
  async proposeOffer(dealId: string, p: { serviceId: string; amount: bigint; mode?: PaymentMode; expiry?: bigint }): Promise<DealStatus> {
    const { t } = await this.deal(dealId);
    if (!t.card.services.some((s) => s.id === p.serviceId)) throw new Error(`seller has no service ${p.serviceId}`);
    const wanted = p.mode ?? "shielded";
    const dec = await this.decide(dealId, p.amount, wanted);
    if (dec.action === "reject") {
      t.last = { from: "buyer", type: "reject", reason: dec.reason };
      await this.save(dealId, t, { state: "rejected", reason: dec.reason });
      return this.status(dealId);
    }
    const mode = dec.mode;
    const expiry = p.expiry ?? BigInt(Math.floor(Date.now() / 1000) + 7200); // default accept + 2 h (P2.1)
    const revision = (t.last?.revision ?? 0) + 1;
    t.serviceId = p.serviceId;
    t.last = { from: "buyer", type: "offer", amount: p.amount.toString(), mode, expiry: expiry.toString(), revision };
    await this.save(dealId, t, { state: "negotiating", mode });
    const { reply } = await this.exchange(dealId, { type: "offer", revision, serviceId: p.serviceId, amount: p.amount.toString(), mode, expiry: expiry.toString() });
    return this.afterReply(dealId, reply);
  }

  async counterOffer(dealId: string, amount: bigint): Promise<DealStatus> {
    const { t } = await this.deal(dealId);
    if (!t.last || !t.serviceId) throw new Error("no offer to counter");
    const mode = (t.last.mode ?? "shielded") as PaymentMode;
    const dec = await this.decide(dealId, amount, mode);
    if (dec.action === "reject") throw new Error(`policy: ${dec.reason}`);
    const revision = (t.last.revision ?? 0) + 1;
    t.last = { from: "buyer", type: "counter", amount: amount.toString(), mode: dec.mode, expiry: t.last.expiry, revision };
    await this.save(dealId, t);
    const { reply } = await this.exchange(dealId, { type: "counter", revision, amount: amount.toString(), mode: dec.mode, expiry: t.last.expiry! });
    return this.afterReply(dealId, reply);
  }

  private async afterReply(dealId: string, reply: Message): Promise<DealStatus> {
    const { t } = await this.deal(dealId);
    if (reply.type === "accept" && reply.agreement && reply.sellerSig) {
      // the seller accepted our terms and signed: verify, then countersign
      return this.countersign(dealId, reply);
    }
    this.recordReply(t, reply);
    await this.save(dealId, t, reply.type === "reject" ? { state: "rejected", reason: reply.reason } : {});
    return this.status(dealId);
  }

  /** accept_offer: accept the seller's last counter (or countersign its agreement). */
  async acceptOffer(dealId: string): Promise<DealStatus> {
    const { row, t } = await this.deal(dealId);
    if (row.state === "agreed") return this.status(dealId);
    if (!t.last || t.last.from !== "seller" || t.last.type !== "counter") throw new Error("nothing to accept (wait for a seller counter)");
    const amount = BigInt(t.last.amount!);
    const dec = await this.decide(dealId, amount, t.last.mode!);
    if (dec.action === "reject") {
      await this.exchange(dealId, { type: "reject", reason: dec.reason });
      await this.save(dealId, t, { state: "rejected", reason: dec.reason });
      return this.status(dealId);
    }
    if (dec.action === "needs-owner-approval") {
      t.pendingDecision = dec.reason;
      await this.save(dealId, t, { state: "needs-owner-approval", reason: dec.reason });
      return this.status(dealId);
    }
    const { reply } = await this.exchange(dealId, { type: "accept", revision: t.last.revision! });
    if (reply.type !== "accept" || !reply.agreement || !reply.sellerSig) return this.afterReply(dealId, reply);
    return this.countersign(dealId, reply);
  }

  /** approve_payment: the owner approves an over-limit deal; the accept then proceeds. */
  async approvePayment(dealId: string): Promise<DealStatus> {
    const { row, t } = await this.deal(dealId);
    if (row.state !== "needs-owner-approval") throw new Error("deal is not waiting for approval");
    t.approved = true;
    delete t.pendingDecision;
    const pending = t.pendingAccept;
    delete t.pendingAccept;
    await this.save(dealId, t, { state: "negotiating", reason: null });
    // the seller may already have signed (it accepted our offer directly): countersign that agreement
    return pending ? this.countersign(dealId, pending) : this.acceptOffer(dealId);
  }

  private async countersign(dealId: string, reply: Extract<Message, { type: "accept" }>): Promise<DealStatus> {
    const { t } = await this.deal(dealId);
    const a = agreementFromJson(reply.agreement!);
    // owner limits apply on every path to a signature, including a seller that accepted our offer outright
    const dec = await this.decide(dealId, a.amount, a.mode);
    if (dec.action === "reject") throw new Error(`policy: ${dec.reason}`);
    if (dec.action === "needs-owner-approval") {
      t.pendingDecision = dec.reason;
      t.pendingAccept = reply;
      await this.save(dealId, t, { state: "needs-owner-approval", reason: dec.reason });
      return this.status(dealId);
    }
    const tr = await this.store.listTranscript(dealId);
    const lastOut = [...tr].reverse().find((e) => e.direction === "out")!;
    await this.checkAgreement(a, t, lastOut.hash as Hex, dealId);
    const sellerSig = sigFromJson(reply.sellerSig!);
    if (!verifyAgreementSignature("seller", a, sellerSig)) throw new Error("seller agreement signature invalid");
    const buyerSig = signAgreement(this.ctx.d.keys.noteKey, "buyer", a);
    const { reply: ack } = await this.exchange(dealId, { type: "accept", revision: a.revision, agreement: agreementToJson(a), sellerSig: reply.sellerSig, buyerSig: sigToJson(buyerSig) });
    if (ack.type !== "accept") throw new Error(`seller did not confirm the agreement (${ack.type})`);
    t.agreement = agreementToJson(a);
    t.sellerSig = reply.sellerSig;
    t.buyerSig = sigToJson(buyerSig);
    t.agreedAt = Math.floor(Date.now() / 1000);
    t.last = { from: "seller", type: "accept", amount: a.amount.toString(), mode: a.mode, expiry: a.expiry.toString(), revision: a.revision };
    await this.save(dealId, t, { state: "agreed", mode: a.mode, commitment: dealCommitment(a).toString() });
    return this.status(dealId);
  }

  /** Every agreement field the buyer can check, before signing anything. */
  private async checkAgreement(a: Agreement, t: BuyerTerms, transcriptRoot: Hex, dealId: string): Promise<void> {
    validateAgreement(a);
    const me = await this.getPassport(this.ctx.wallet);
    const seller = await this.getPassport(t.sellerWallet);
    const mine = notePublicKey(this.ctx.d.keys);
    const want = t.last!;
    const svc = t.card.services.find((s) => s.id === t.serviceId);
    const errors = [
      [a.dealId.toString() !== dealId, "dealId"], [a.transcriptRoot !== transcriptRoot, "transcriptRoot"], [a.amount.toString() !== want.amount, "amount"], [a.mode !== want.mode, "mode"],
      [a.expiry.toString() !== want.expiry, "expiry"], [a.revision !== want.revision, "revision"], [a.serviceId !== t.serviceId, "serviceId"],
      [!svc || a.serviceDigest !== svc.serviceDigest, "serviceDigest"], [a.buyerKey[0] !== mine[0] || a.buyerKey[1] !== mine[1], "buyerKey"],
      [a.buyerKey[0] !== me.noteKey[0] || a.buyerKey[1] !== me.noteKey[1], "buyer passport key"],
      [a.sellerKey[0] !== seller.noteKey[0] || a.sellerKey[1] !== seller.noteKey[1], "sellerKey"],
      [!isAddressEqual(a.buyerWallet, this.ctx.wallet) || !isAddressEqual(a.sellerWallet, t.sellerWallet), "wallets"],
      [a.chainId !== this.ctx.d.net.chainId || !isAddressEqual(a.pool, this.ctx.d.deployment.pool) || a.verifierVersion !== this.ctx.d.deployment.verifierVersion, "domain"],
      [!isAddressEqual(a.asset, this.ctx.d.deployment.asset), "asset"],
      [a.expiry <= BigInt(Math.floor(Date.now() / 1000)), "expired"],
    ].filter(([bad]) => bad).map(([, f]) => f);
    if (errors.length) throw new Error(`agreement mismatch: ${errors.join(", ")}`);
  }

  // ---------------- settlement ----------------
  /** settle_deal. Never re-run on a pending op: the journal makes it resume instead (see deal_status). */
  async settleDeal(dealId: string): Promise<DealStatus> {
    const { row, t } = await this.deal(dealId);
    if (!t.agreement) throw new Error("deal is not agreed");
    if (row.state === "delivered" || row.state === "closed") return this.status(dealId);
    const a = agreementFromJson(t.agreement);
    const t0 = Date.now();
    // one settlement runner per deal (row lock + lease): a concurrent call must not reserve a second note
    const lock = `settle:${dealId}`;
    await this.store.journal(lock, "settle-lock", dealId, {});
    if (!(await this.store.claimOp(lock, 600))) throw new Error("settlement already running for this deal; use deal_status");
    try {
      if (!t.settlement) {
        if (a.mode === "shielded") await this.settleShielded(dealId, a);
        else await this.settlePublic(dealId, a);
      }
      await this.deliver(dealId);
      await this.store.updateOp(lock, { state: "done" });
    } finally {
      await this.store.releaseOp(lock);
    }
    this.ctx.d.onTiming?.({ step: "settle-total", ms: Date.now() - t0 });
    return this.status(dealId);
  }

  private async settleShielded(dealId: string, a: Agreement): Promise<void> {
    const opRef = `transfer:${dealId}`;
    let op = await this.store.getOp(opRef);
    if (!op) {
      const w = wallet(this.ctx);
      await syncTree(this.store, this.ctx.contracts, { chunk: this.ctx.d.net.logChunk });
      // a crash before the journal write left our note reserved under this op ref: reuse it, never a second note
      const mine = (await w.listSpendable(opRef)).filter((n) => n.reservedBy === opRef && n.note.amount >= a.amount);
      let pick: SpendableNote | undefined = mine[0] ?? selectNoteFor((await w.listSpendable()).map((n) => ({ ...n, amount: n.note.amount })), a.amount);
      let inline = false;
      if (!pick) {
        // fallback (D-23): fund the smallest fixed amount >= the deal inline; no merging
        if (a.amount > MAX_NOTE) {
          await this.store.updateDeal(dealId, { state: "needs-owner-approval", reason: "amount-exceeds-max-note" });
          throw new Error("amount-exceeds-max-note");
        }
        await this.store.updateDeal(dealId, { state: "funding", reason: "inline funding: adds the deposit time (U-9)" });
        const fixed = smallestFixedAtLeast(a.amount)!;
        await this.ctx.timed("inline-funding", () => prefund(this.ctx, fixed, dealId));
        pick = selectNoteFor((await w.listSpendable()).map((n) => ({ ...n, amount: n.note.amount })), a.amount);
        if (!pick) throw new Error("inline funding produced no usable note");
        inline = true;
        await this.store.updateDeal(dealId, { state: "funded" });
      }
      if (!(await w.reserve(pick.commitment, opRef))) throw new Error("note was reserved concurrently; retry");
      this.ctx.crash("after-reserve:transfer");
      const change: OwnedNote = w.createNote(pick.note.amount - a.amount);
      await w.addPending(change, dealId); // recorded before the proof is submitted
      const { t } = await this.deal(dealId);
      const tree = await loadTree(this.store, this.ctx.d.deployment.pool);
      const input = buildTransferInput({
        agreement: a, buyerSig: sigFromJson(t.buyerSig!), sellerSig: sigFromJson(t.sellerSig!),
        input: pick.note, inputLeafIndex: pick.leafIndex, tree, change,
      });
      await this.store.updateDeal(dealId, { state: "settling" });
      const proof = await this.ctx.timed("prove-transfer", () => this.ctx.prover.prove("transfer", input));
      op = await this.store.journal(opRef, "transfer", dealId, { proof, input: pick.commitment, change: input.changeCommitment.toString(), dealNullifier: dealNullifier(a).toString(), inline });
    }
    this.ctx.crash("after-journal:transfer");
    await this.runTransfer(dealId, opRef);
  }

  /** Submits (or observes) a journaled transfer. Recovery path too: a consumed deal nullifier means it landed. */
  async runTransfer(dealId: string, opRef: string): Promise<void> {
    const op = (await this.store.getOp(opRef))!;
    const p = op.payload as { proof: ProofCalldata; input: string; change: string; dealNullifier: string; inline?: boolean };
    let txHash = op.txHash as Hex | null;
    if (!txHash) {
      if (await this.ctx.contracts.dealConsumed(BigInt(p.dealNullifier))) txHash = await this.findTx("DealTransferred", BigInt(p.dealNullifier));
      else {
        try {
          txHash = (await this.ctx.d.relayer.transfer(p.proof)).txHash;
        } catch (e) {
          if (!(e instanceof RelayerError) || !(await this.ctx.contracts.dealConsumed(BigInt(p.dealNullifier)))) throw e;
          txHash = await this.findTx("DealTransferred", BigInt(p.dealNullifier));
        }
      }
      await this.store.updateOp(opRef, { state: "submitted", txHash });
      this.ctx.crash("after-broadcast:transfer");
    }
    const w = wallet(this.ctx);
    let receipt;
    try {
      receipt = await waitFor(this.ctx.d.pub, txHash, { blocks: 1 }, { pollMs: this.ctx.pollMs });
    } catch (e) {
      if (/reverted/.test((e as Error).message) && !(await this.ctx.contracts.dealConsumed(BigInt(p.dealNullifier)))) {
        await w.release(p.input);
        await this.store.updateOp(opRef, { state: "failed", result: { error: "transfer reverted" } });
        await this.store.updateDeal(dealId, { state: "failed", reason: "transfer reverted (expired agreement or stale proof)" });
      }
      throw e;
    }
    await w.markSpent(p.input);
    await syncTree(this.store, this.ctx.contracts, { chunk: this.ctx.d.net.logChunk });
    const leaf = await this.store.findLeaf(this.ctx.d.deployment.pool, p.change);
    if (leaf) await w.markInserted(p.change, leaf.leafIndex);
    await this.store.updateOp(opRef, { state: "done" });
    const { t } = await this.deal(dealId);
    t.settlement = { kind: "shielded", txHash, blockNumber: Number(receipt.blockNumber), inlineFunding: p.inline };
    await this.save(dealId, t, { state: "settled" });
  }

  private async findTx(event: "DealTransferred", dealNullifierValue: bigint): Promise<Hex> {
    const { pub, deployment, net } = this.ctx.d;
    const logs = await eventsInChunks((fromBlock, toBlock) => pub.getContractEvents({
      address: deployment.pool, abi: supercutsShieldedPoolAbi, eventName: event, args: { dealNullifier: dealNullifierValue }, fromBlock, toBlock,
    }), { from: BigInt(deployment.deployedAtOrBeforeBlock), to: await pub.getBlockNumber(), chunk: net.logChunk, stopOnFirst: true });
    if (!logs.length) throw new Error("transfer consumed but no DealTransferred log found");
    return logs[0].transactionHash;
  }

  private async settlePublic(dealId: string, a: Agreement): Promise<void> {
    const opRef = `public:${dealId}`;
    const { t } = await this.deal(dealId);
    await this.store.journal(opRef, "public-pay", dealId, { rail: this.ctx.rail, payTo: a.sellerWallet, amount: a.amount.toString() });
    this.ctx.crash("after-journal:public");
    const op = (await this.store.getOp(opRef))!;
    const rail = (op.payload as { rail: "hsp" | "eip3009" }).rail; // the journaled rail, never today's config
    const r = (op.result ?? {}) as { flowId?: string; paymentRequestId?: string; submitted?: boolean; authorization?: Record<string, string>; signature?: Hex; txHash?: Hex };
    await this.store.updateDeal(dealId, { state: "paying" });
    let txHash = op.txHash as Hex | null;
    if (rail === "hsp") {
      // the buyer creates the public order from its allowlisted machine (D-32); pay_to = seller passport wallet
      if (!this.ctx.d.hsp) throw new Error("hsp rail needs an HSP client");
      const hsp = await this.ctx.d.hsp();
      const token = resolveToken(await hsp.chainConfig(), this.ctx.d.net.chainId);
      if (!r.flowId) {
        const o = await hsp.createOrder({ orderId: `sc-pub-${dealId}`, payTo: a.sellerWallet, amount: a.amount, token, description: `Supercuts deal ${a.serviceId}`, expiresAt: new Date(Date.now() + 30 * 60_000) });
        Object.assign(r, o);
        await this.store.updateOp(opRef, { hspPaymentRequestId: o.paymentRequestId, result: r });
        await this.store.upsertHspPayment({ flowId: o.flowId, opRef, paymentRequestId: o.paymentRequestId, payTo: a.sellerWallet, amount: a.amount, status: "payment-required" });
      }
      if (!r.submitted) {
        await hsp.payOrder(r.flowId!, this.ctx.d.keys.wallet, { payTo: a.sellerWallet, amount: a.amount, token }, {
          onQuote: async (q) => requireBalance(this.ctx, BigInt(q.token_total_raw)),
          onSubmit: async () => this.store.updateOp(opRef, { state: "submitted", result: { ...r, submitted: true } }),
        });
        r.submitted = true;
      }
      const s = await hsp.poll(r.flowId!, {
        timeoutMs: 180_000,
        onStatus: async (st) => this.store.upsertHspPayment({ flowId: r.flowId!, opRef, payTo: a.sellerWallet, amount: a.amount, status: st.status, txHash: st.txHash, attributionVerified: st.attributionVerified }),
      });
      if (s.status === "payment-failed") throw new Error("HSP payment failed");
      if (s.timedOut || !s.txHash) throw new Error("HSP payment still pending; deal_status will resume it");
      if (!s.attributionVerified) throw new Error("HSP did not verify attribution");
      txHash = s.txHash;
    } else if (!txHash) {
      if (!r.authorization) {
        await requireBalance(this.ctx, a.amount);
        const sa = await signAuthorization(this.ctx.d.pub, this.ctx.d.deployment.asset, this.ctx.d.keys.wallet, a.sellerWallet, a.amount);
        r.authorization = authorizationToJson(sa.authorization);
        r.signature = sa.signature;
        await this.store.updateOp(opRef, { result: r });
      }
      const used = await this.ctx.d.pub.readContract({ address: this.ctx.d.deployment.asset, abi: erc20Abi, functionName: "authorizationState", args: [this.ctx.wallet, r.authorization.nonce as Hex] });
      if (used) {
        const { pub, deployment, net } = this.ctx.d;
        const nonce = r.authorization.nonce as Hex; // narrowed here; the closure below would lose it
        const logs = await eventsInChunks((fromBlock, toBlock) => pub.getContractEvents({ address: deployment.asset, abi: authorizationUsedAbi, eventName: "AuthorizationUsed", args: { authorizer: this.ctx.wallet, nonce }, fromBlock, toBlock }),
          { from: BigInt(deployment.deployedAtOrBeforeBlock), to: await pub.getBlockNumber(), chunk: net.logChunk, stopOnFirst: true });
        if (!logs.length) throw new Error("authorization used but its transfer was not found");
        txHash = logs[0].transactionHash;
      } else {
        txHash = (await this.ctx.d.relayer.eip3009({ authorization: r.authorization, signature: r.signature!, target: { kind: "seller", handle: t.sellerHandle } })).txHash;
      }
      await this.store.updateOp(opRef, { state: "submitted", txHash: txHash! });
    }
    await this.store.updateOp(opRef, { state: "done", txHash: txHash! });
    await waitFor(this.ctx.d.pub, txHash!, { blocks: 1 }, { pollMs: this.ctx.pollMs });
    t.settlement = { kind: rail === "hsp" ? "hsp" : "eip3009", txHash: txHash!, flowId: r.flowId, paymentRequestId: r.paymentRequestId };
    await this.save(dealId, t, { state: "paid" });
  }

  /** Sends the settlement notice and waits for the seller's delivery (202 + poll while it confirms). */
  private async deliver(dealId: string): Promise<void> {
    const { t } = await this.deal(dealId);
    if (t.delivery) return;
    const s = t.settlement!;
    const { reply } = await this.exchange(dealId, { type: "note-delivery", kind: s.kind, txHash: s.txHash, flowId: s.flowId, paymentRequestId: s.paymentRequestId }, { pollTimeoutMs: 180_000 });
    if (reply.type !== "delivery") throw new Error(`seller answered ${reply.type} instead of delivery`);
    t.delivery = reply.artifact;
    await this.save(dealId, t, { state: "delivered" });
  }

  // ---------------- status / recovery ----------------
  async status(dealId: string): Promise<DealStatus> {
    const { row, t } = await this.deal(dealId);
    const ops = (await this.store.listOps()).filter((o) => o.dealId === dealId && o.kind !== "settle-lock");
    return {
      dealId, state: row.state, mode: row.mode, seller: t.sellerHandle, last: t.last, amount: t.agreement ? String(t.agreement.amount) : t.last?.amount,
      settlement: t.settlement, delivery: t.delivery, reason: row.reason ?? t.pendingDecision ?? null,
      note: ops.length ? `pending operations: ${ops.map((o) => o.kind).join(", ")} (resume with recover, never settle twice)` : undefined,
    };
  }

  /** Replays the journal: observes chain/HSP state for every open op and finishes it without double-sending. */
  async recover(): Promise<{ resumed: string[] }> {
    const resumed: string[] = [];
    const { runFunding, claimDeposit } = await import("./funding.ts");
    for (const op of await this.store.listOps()) {
      if (op.kind === "settle-lock" || op.kind === "withdraw") continue;
      const lease = await this.store.claimOp(op.opRef);
      if (!lease) continue;
      try {
        if (op.kind === "fund") await runFunding(this.ctx, op.opRef);
        else if (op.kind === "claim") await claimDeposit(this.ctx, op.opRef.slice("claim:".length));
        else if (op.kind === "transfer") await this.runTransfer(op.dealId!, op.opRef);
        else if (op.kind === "public-pay") await this.settlePublic(op.dealId!, agreementFromJson((await this.deal(op.dealId!)).t.agreement!));
        resumed.push(op.opRef);
      } finally {
        await this.store.releaseOp(op.opRef);
      }
    }
    for (const d of await this.store.listDeals()) {
      const t = d.terms as unknown as BuyerTerms;
      if (d.role === "buyer" && t?.settlement && !t.delivery && d.state !== "failed") { await this.deliver(d.dealId); resumed.push(`deliver:${d.dealId}`); }
    }
    // close the per-deal settle locks of deals that are finished
    for (const op of await this.store.listOps()) {
      if (op.kind !== "settle-lock") continue;
      const d = await this.store.getDeal(op.dealId!);
      if (d && (d.state === "delivered" || d.state === "closed" || d.state === "failed")) await this.store.updateOp(op.opRef, { state: "done" });
    }
    return { resumed };
  }

  /** Waits until a fresh tree sync has run (used by callers that need current roots). */
  async sync(): Promise<void> {
    await syncTree(this.store, this.ctx.contracts, { chunk: this.ctx.d.net.logChunk });
  }
  async waitBlocks(n: number): Promise<void> {
    const start = await this.ctx.d.pub.getBlockNumber();
    while ((await this.ctx.d.pub.getBlockNumber()) < start + BigInt(n)) await sleep(this.ctx.pollMs);
  }
  canonical(dealId: string): Promise<string> {
    return this.deal(dealId).then(({ t }) => canonicalJson(t.agreement ?? {}));
  }
}
