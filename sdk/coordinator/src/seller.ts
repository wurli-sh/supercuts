// Seller agent (hosted in services/sellers or self-hosted). Sells, never spends (D-29): it holds the BabyJub signing
// key, the wallet key and uploaded spend *tags*, never spend secrets, and never proves.
import { randomBytes } from "node:crypto";
import { decodeEventLog, getAddress, isAddressEqual, type Address, type Hex } from "viem";
import {
  agreementFromJson, agreementPaymentSalt, agreementToJson, canonicalJson, dealCommitment, noteCommitment, randomBytes32, randomField,
  serviceDigest, signAgreement, verifyAgreementSignature, type Agreement, type PaymentMode, type ServiceDescription,
} from "@supercuts-seoul/core";
import { erc20Abi, supercutsShieldedPoolAbi, syncTree, waitFor } from "@supercuts-seoul/evm";
import {
  assertMessage, envelopeHash, openEnvelopeWithKey, verifyEnvelopeSignature, sealEnvelopeWithKey, sigFromJson, sigToJson,
  ZERO_HASH, type A2AHandler, type A2AResult, type AgentCard, type Envelope, type Message,
} from "@supercuts-seoul/transport";
import { decideSeller, policyFromChain } from "./policy.ts";
import { signRequest } from "./relayer-api.ts";
import { notePublicKey, type Ctx } from "./context.ts";

export interface CatalogItem extends ServiceDescription { price: bigint; artifact: (dealId: string) => unknown }
export interface SellerTerms {
  buyerWallet: Address; serviceId?: string;
  current?: { amount: string; mode: PaymentMode; expiry: string; revision: number };
  agreement?: Record<string, unknown>; sellerSig?: { R8x: string; R8y: string; S: string }; buyerSig?: { R8x: string; R8y: string; S: string };
  tagIndex?: number; paymentCommitment?: string; agreedAt?: number; settlement?: { kind: string; txHash: Hex; recordTx?: Hex | null }; delivered?: boolean;
}
export const TAGS_LOW = 20;

export class SellerCoordinator implements A2AHandler {
  readonly ctx: Ctx;
  readonly handle: string;
  readonly catalog: CatalogItem[];
  readonly confirmations: number | "safe";
  private inflight = new Map<string, Promise<void>>();
  constructor(ctx: Ctx, handle: string, catalog: CatalogItem[], opts: { confirmations?: number | "safe" } = {}) {
    this.ctx = ctx;
    this.handle = handle;
    this.catalog = catalog;
    this.confirmations = opts.confirmations ?? ctx.d.net.sellerConfirmations;
  }
  private get store() { return this.ctx.store; }

  async card(): Promise<AgentCard> {
    const nk = notePublicKey(this.ctx.d.keys);
    return {
      handle: this.handle, wallet: this.ctx.wallet, transportKey: this.ctx.d.keys.transport.publicKey, noteKey: [nk[0].toString(), nk[1].toString()],
      services: this.catalog.map((c) => ({ id: c.id, name: c.name, description: c.description, deliverable: c.deliverable, serviceDigest: serviceDigest(c), price: c.price.toString() })),
      modes: ["shielded", "public"], chainId: this.ctx.d.net.chainId, pool: this.ctx.d.deployment.pool,
    };
  }

  async receive(e: Envelope): Promise<A2AResult> {
    if (!e || e.v !== 1 || typeof e.dealId !== "string" || !/^\d{1,39}$/.test(e.dealId)) return { status: 400, error: "bad envelope" };
    if (!isAddressEqual(e.recipient, this.ctx.wallet)) return { status: 400, error: "not addressed to this seller" };
    // cheap check first (signature), then the on-chain passport lookup
    try { await verifyEnvelopeSignature(e); } catch { return { status: 400, error: "bad envelope signature" }; }
    const buyer = await this.ctx.passport(getAddress(e.sender));
    if (!buyer) return { status: 403, error: "sender has no passport" };
    let opened: { body: Message; key: Hex };
    try {
      opened = await openEnvelopeWithKey<Message>(e, { wallet: this.ctx.wallet, transport: this.ctx.d.keys.transport });
      assertMessage(opened.body);
    } catch (err) {
      return { status: 400, error: (err as Error).message };
    }
    const row = await this.store.getDeal(e.dealId);
    if (row && !isAddressEqual(row.counterparty as Address, e.sender)) return { status: 403, error: "deal belongs to another buyer" };
    const tr = await this.store.listTranscript(e.dealId);
    const prev = (tr.at(-1)?.hash as Hex | undefined) ?? ZERO_HASH;
    const hash = envelopeHash(e);
    // a buyer retrying the exact envelope we already took (lost reply, sleeping host) gets the same answer back
    const same = tr.find((x) => x.seq === e.seq && x.direction === "in" && x.hash === hash);
    if (same) {
      const reply = tr.find((x) => x.seq === e.seq + 1 && x.direction === "out");
      if (reply) return { status: 200, envelope: reply.envelope as unknown as Envelope };
      const token = await this.store.latestReplyToken(e.dealId);
      if (token) return this.poll(token);
      return { status: 409, error: "envelope already received; no reply recorded" };
    }
    if (e.seq !== tr.length + 1 || e.prevHash !== prev) return { status: 409, error: "replayed or out-of-order envelope" };
    if (!row) await this.store.insertDeal({ dealId: e.dealId, role: "seller", state: "negotiating", counterparty: getAddress(e.sender), terms: { buyerWallet: getAddress(e.sender) } satisfies SellerTerms });
    await this.store.appendEnvelope(e.dealId, e.seq, "in", e, { body: opened.body, key: opened.key }, hash, prev);

    const m = opened.body;
    if (m.type === "note-delivery") {
      const token = randomBytes(12).toString("base64url");
      await this.store.putReply(token, e.dealId, null);
      const job = this.settle(e.dealId, m, token).catch(async (err) => {
        this.ctx.log("seller-settle-error", { dealId: e.dealId, error: (err as Error).message });
        await this.store.putReply(token, e.dealId, null, (err as Error).message);
      }).finally(() => this.inflight.delete(token));
      this.inflight.set(token, job);
      return { status: 202, poll: token };
    }
    const reply = await this.respond(e.dealId, m, hash, { tier: buyer.tier, wallet: buyer.wallet, noteKey: buyer.noteKey });
    return { status: 200, envelope: await this.send(e.dealId, reply) };
  }

  async poll(token: string): Promise<A2AResult> {
    const r = await this.store.getReply(token);
    if (!r) return { status: 404, error: "unknown token" };
    if (r.error) return { status: 422, error: r.error };
    if (!r.envelope && !this.inflight.has(token)) this.resume(token, r.dealId); // the process restarted mid-settlement
    if (!r.envelope) return { status: 202, poll: token };
    return { status: 200, envelope: r.envelope as Envelope };
  }
  /** Restarts a settlement whose job died with the process (Render sleeps/redeploys): idempotent. */
  private resume(token: string, dealId: string): void {
    const job = (async () => {
      const tr = await this.store.listTranscript(dealId);
      const row = await this.store.getDeal(dealId);
      const delivered = [...tr].reverse().find((e) => e.direction === "out" && (e.body as { body: Message }).body.type === "delivery");
      if (row?.state === "delivered" && delivered) { await this.store.putReply(token, dealId, delivered.envelope); return; }
      const nd = [...tr].reverse().find((e) => e.direction === "in" && (e.body as { body: Message }).body.type === "note-delivery");
      if (!nd) throw new Error("no settlement notice to resume");
      await this.settle(dealId, (nd.body as { body: Extract<Message, { type: "note-delivery" }> }).body, token);
    })().catch(async (err) => { await this.store.putReply(token, dealId, null, (err as Error).message); }).finally(() => this.inflight.delete(token));
    this.inflight.set(token, job);
  }
  /** Test helper: waits for background settlement jobs. */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.inflight.values()]);
  }

  private async send(dealId: string, body: Message): Promise<Envelope> {
    const row = (await this.store.getDeal(dealId))!;
    const buyer = (await this.ctx.passport(row.counterparty as Address))!;
    const tr = await this.store.listTranscript(dealId);
    const seq = tr.length + 1;
    const prevHash = tr.at(-1)!.hash as Hex;
    const { envelope, key } = await sealEnvelopeWithKey({ wallet: this.ctx.d.keys.wallet, dealId, seq, prevHash, recipient: buyer.wallet, recipientTransportKey: buyer.transportKey, body });
    await this.store.appendEnvelope(dealId, seq, "out", envelope, { body, key }, envelopeHash(envelope), prevHash);
    return envelope;
  }

  private async respond(dealId: string, m: Message, inHash: Hex, buyer: { tier: number; wallet: Address; noteKey: [bigint, bigint] }): Promise<Message> {
    const row = (await this.store.getDeal(dealId))!;
    const t = (row.terms ?? { buyerWallet: buyer.wallet }) as unknown as SellerTerms;
    const save = (patch: Parameters<Ctx["store"]["updateDeal"]>[1] = {}) => this.store.updateDeal(dealId, { ...patch, terms: t });
    if (row.state === "rejected" || row.state === "failed") return { type: "reject", reason: "deal closed" };

    if (m.type === "offer" || m.type === "counter") {
      if (t.agreement) return { type: "reject", reason: "already agreed" };
      const now = BigInt(Math.floor(Date.now() / 1000));
      if (BigInt(m.expiry) < now + 600n || BigInt(m.expiry) > now + 7n * 86_400n) return { type: "reject", reason: "expiry must be 10 min to 7 days ahead" };
      if (m.type === "offer") t.serviceId = m.serviceId;
      const item = this.catalog.find((c) => c.id === t.serviceId);
      if (!item) { await save({ state: "rejected", reason: "unknown service" }); return { type: "reject", reason: "unknown service" }; }
      const me = policyFromChain(await this.ctx.contracts.policyOf(this.ctx.wallet));
      const self = await this.ctx.passport(this.ctx.wallet);
      const dec = decideSeller({ self: { tier: self!.tier, policy: me }, buyer: { tier: buyer.tier, policy: me }, amount: BigInt(m.amount), mode: m.mode, price: item.price, revision: m.revision });
      if (dec.action === "reject" || dec.action === "needs-owner-approval") { await save({ state: "rejected", reason: dec.reason }); return { type: "reject", reason: dec.reason }; }
      if (dec.action === "counter") {
        t.current = { amount: dec.amount.toString(), mode: dec.mode, expiry: m.expiry, revision: m.revision + 1 };
        await save({ mode: dec.mode });
        return { type: "counter", revision: m.revision + 1, amount: dec.amount.toString(), mode: dec.mode, expiry: m.expiry };
      }
      t.current = { amount: m.amount, mode: m.mode, expiry: m.expiry, revision: m.revision };
      return this.proposeAgreement(dealId, t, inHash, buyer, save);
    }
    if (m.type === "accept" && !m.agreement) {
      if (!t.current || m.revision !== t.current.revision) return { type: "reject", reason: "accept does not match our last terms" };
      return this.proposeAgreement(dealId, t, inHash, buyer, save);
    }
    if (m.type === "accept" && m.agreement && m.buyerSig) {
      if (!t.agreement || canonicalJson(m.agreement) !== canonicalJson(t.agreement)) return { type: "reject", reason: "agreement differs" };
      const a = agreementFromJson(t.agreement);
      if (!verifyAgreementSignature("buyer", a, sigFromJson(m.buyerSig))) return { type: "reject", reason: "bad buyer signature" };
      t.buyerSig = m.buyerSig;
      t.agreedAt = Math.floor(Date.now() / 1000);
      await save({ state: "agreed", commitment: dealCommitment(a).toString() });
      return { type: "accept", revision: a.revision, agreement: t.agreement, sellerSig: t.sellerSig, buyerSig: t.buyerSig };
    }
    if (m.type === "reject") {
      await save({ state: "rejected", reason: m.reason });
      if (!t.buyerSig) await this.store.releaseTag(dealId); // an unsigned deal gives its spend tag back
      return { type: "reject", reason: "acknowledged" };
    }
    return { type: "reject", reason: `unexpected ${m.type}` };
  }

  private async proposeAgreement(dealId: string, t: SellerTerms, transcriptRoot: Hex, buyer: { wallet: Address; noteKey: [bigint, bigint] }, save: (p?: Parameters<Ctx["store"]["updateDeal"]>[1]) => Promise<void>): Promise<Message> {
    const c = t.current!;
    const item = this.catalog.find((x) => x.id === t.serviceId)!;
    let recipientSpendTag = 0n;
    if (c.mode === "shielded") {
      const tag = await this.store.assignTag(dealId);
      if (!tag) { await save({ state: "rejected", reason: "no-spend-tags" }); return { type: "reject", reason: "no-spend-tags" }; }
      recipientSpendTag = BigInt(tag.tag);
      t.tagIndex = tag.index;
    }
    const a: Agreement = {
      dealId: BigInt(dealId), revision: c.revision, transcriptRoot, serviceDigest: serviceDigest(item), settlementNonce: randomBytes32(),
      asset: this.ctx.d.deployment.asset, amount: BigInt(c.amount), blinding: randomField(), buyerKey: buyer.noteKey,
      sellerKey: notePublicKey(this.ctx.d.keys), recipientSpendTag, expiry: BigInt(c.expiry), mode: c.mode, chainId: this.ctx.d.net.chainId,
      pool: this.ctx.d.deployment.pool, verifierVersion: this.ctx.d.deployment.verifierVersion, buyerWallet: buyer.wallet,
      sellerWallet: this.ctx.wallet, serviceId: item.id,
    };
    const sig = signAgreement(this.ctx.d.keys.noteKey, "seller", a);
    t.agreement = agreementToJson(a);
    t.sellerSig = sigToJson(sig);
    if (c.mode === "shielded") {
      // the payment note is fully determined by the agreement: record it as expected (no secret here)
      t.paymentCommitment = noteCommitment({
        chainId: a.chainId, pool: a.pool, verifierVersion: a.verifierVersion, asset: a.asset, amount: a.amount,
        ownerAx: a.sellerKey[0], ownerAy: a.sellerKey[1], spendTag: a.recipientSpendTag, salt: agreementPaymentSalt(a),
      }).toString();
      await this.store.insertNote({ commitment: t.paymentCommitment, kind: "payment", status: "expected", dealId, tagIndex: t.tagIndex });
    }
    await save({ mode: c.mode });
    return { type: "accept", revision: a.revision, agreement: t.agreement, sellerSig: t.sellerSig };
  }

  /** note-delivery: confirm on chain (never via HSP, D-32), then deliver. */
  private async settle(dealId: string, m: Extract<Message, { type: "note-delivery" }>, token: string): Promise<void> {
    const row = (await this.store.getDeal(dealId))!;
    const t = row.terms as unknown as SellerTerms;
    if (!t.agreement || !t.buyerSig) throw new Error("deal not agreed");
    if (t.delivered) throw new Error("already delivered");
    const a = agreementFromJson(t.agreement);
    const level = this.confirmations === "safe" ? "safe" : { blocks: this.confirmations };
    const receipt = await waitFor(this.ctx.d.pub, m.txHash as Hex, level, { pollMs: this.ctx.pollMs, timeoutMs: 170_000 });
    if (a.mode === "shielded") {
      if (m.kind !== "shielded") throw new Error("shielded deal needs a shielded settlement");
      const commitment = dealCommitment(a);
      const hit = receipt.logs.some((l) => {
        if (!isAddressEqual(l.address, this.ctx.d.deployment.pool)) return false;
        try { const ev = decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics }); return ev.eventName === "DealTransferred" && ev.args.dealCommitment === commitment; } catch { return false; }
      });
      if (!hit) throw new Error("no DealTransferred for this deal in that transaction");
      await syncTree(this.store, this.ctx.contracts, { chunk: this.ctx.d.net.logChunk });
      const leaf = await this.store.findLeaf(this.ctx.d.deployment.pool, t.paymentCommitment!);
      if (!leaf) throw new Error("payment note not in the tree");
      await this.store.updateNote(t.paymentCommitment!, { status: "received", leafIndex: leaf.leafIndex });
      t.settlement = { kind: "shielded", txHash: m.txHash as Hex };
    } else {
      if (m.kind === "shielded") throw new Error("public deal needs a public payment");
      let paid = 0n;
      for (const l of receipt.logs) {
        if (!isAddressEqual(l.address, this.ctx.d.deployment.asset)) continue;
        try {
          const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
          if (ev.eventName === "Transfer" && isAddressEqual(ev.args.to, this.ctx.wallet) && isAddressEqual(ev.args.from, a.buyerWallet)) paid += ev.args.value;
        } catch { /* other event */ }
      }
      if (paid < a.amount) throw new Error(`payment ${paid} below the agreed ${a.amount}`);
      const blk = await this.ctx.d.pub.getBlock({ blockNumber: receipt.blockNumber });
      if (t.agreedAt && Number(blk.timestamp) < t.agreedAt - 60) throw new Error("payment predates the agreement");
      const used = await this.store.getOp(`paid:${m.txHash.toLowerCase()}`);
      if (used && used.dealId !== dealId) throw new Error("payment already used for another deal");
      await this.store.journal(`paid:${m.txHash.toLowerCase()}`, "public-payment", dealId, {});
      const req = await signRequest(`public-settlement@${this.ctx.d.net.chainId}`, this.ctx.d.keys.wallet, {
        kind: m.kind, txHash: m.txHash as Hex, paymentRequestId: m.paymentRequestId, dealCommitment: dealCommitment(a).toString(), amount: a.amount.toString(), buyer: a.buyerWallet,
      });
      const rec = await this.ctx.d.relayer.publicSettlement(req);
      if (rec.txHash) await waitFor(this.ctx.d.pub, rec.txHash, { blocks: 1 }, { pollMs: this.ctx.pollMs });
      t.settlement = { kind: m.kind, txHash: m.txHash as Hex, recordTx: rec.txHash };
    }
    await this.store.updateDeal(dealId, { state: "settled", terms: t });
    const item = this.catalog.find((c) => c.id === a.serviceId)!;
    t.delivered = true;
    await this.store.updateDeal(dealId, { state: "delivered", terms: t });
    const env = await this.send(dealId, { type: "delivery", artifact: item.artifact(dealId) });
    await this.store.putReply(token, dealId, env);
  }

  // ---------------- owner side (hosted endpoints; the service checks the owner signature) ----------------
  async addTags(tags: { index: number; tag: string }[]): Promise<{ added: number; unused: number }> {
    for (const t of tags) if (!/^\d{1,78}$/.test(t.tag) || !Number.isInteger(t.index) || t.index < 0) throw new Error("bad tag");
    const added = await this.store.insertTags(tags);
    return { added, unused: await this.store.countUnusedTags() };
  }
  /** Received payment notes with everything the owner needs to rebuild them locally (no secrets exist here). */
  async receivedNotes(): Promise<{ commitment: string; amount: string; tagIndex: number; leafIndex: number; settlementNonce: string; dealId: string }[]> {
    const out = [];
    for (const n of await this.store.listNotes(["received"])) {
      const d = await this.store.getDeal(n.dealId!);
      const a = (d!.terms as unknown as SellerTerms).agreement!;
      out.push({ commitment: n.commitment, amount: String(a.amount), tagIndex: n.tagIndex!, leafIndex: n.leafIndex!, settlementNonce: String(a.settlementNonce), dealId: n.dealId! });
    }
    return out;
  }
  async health(): Promise<{ handle: string; registered: boolean; unusedTags: number; tagsLow: boolean }> {
    const unused = await this.store.countUnusedTags();
    return { handle: this.handle, registered: Boolean(await this.ctx.passport(this.ctx.wallet)), unusedTags: unused, tagsLow: unused < TAGS_LOW };
  }
  async listNegotiations() {
    return (await this.store.listDeals()).map((d) => ({ dealId: d.dealId, state: d.state, mode: d.mode, buyer: d.counterparty, amount: (d.terms as unknown as SellerTerms)?.current?.amount }));
  }
}
