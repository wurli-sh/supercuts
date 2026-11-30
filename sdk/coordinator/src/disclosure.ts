// Single-deal disclosure (P2.6). The package carries the agreement opening, both EdDSA signatures, the signed
// transcript plus each message's key (so the auditor can decrypt and check the wallet-signed plaintext), and the
// settlement reference; it is sealed to the auditor's X25519 key and reveals nothing about other deals.
import { decodeEventLog, isAddressEqual, keccak256, toHex, type Address, type Hex } from "viem";
import { agreementFromJson, canonicalJson, dealCommitment, verifyAgreementSignature, type DisclosurePackage } from "@supercuts-seoul/core";
import { Contracts, erc20Abi, eventsInChunks, supercutsPassportAbi, supercutsShieldedPoolAbi, type Deployment, type Public } from "@supercuts-seoul/evm";

/** Event-lookup window for the auditor (no network config here): HSK RPCs page at 1,000 (sdk/evm config LOG_CHUNK). */
const LOOKUP_CHUNK = 1_000;
import type { Store } from "@supercuts-seoul/store";
import { decryptWithKey, openFromKey, sealToKey, verifyChain, verifyEnvelopeSignature, type Envelope, type Message, type TransportKeys } from "@supercuts-seoul/transport";
import { sigFromJson } from "@supercuts-seoul/transport";

export interface SealedDisclosure { v: 1; epk: Hex; nonce: Hex; ciphertext: Hex }

export async function discloseDeal(store: Store, dealId: string, auditorKey: Hex, chainId: number): Promise<SealedDisclosure> {
  const d = await store.getDeal(dealId);
  if (!d) throw new Error("unknown deal");
  const t = d.terms as Record<string, unknown> & { agreement?: Record<string, unknown>; buyerSig?: never; sellerSig?: never; settlement?: { kind: string; txHash: Hex; blockNumber?: number; paymentRequestId?: string; recordTx?: Hex } };
  if (!t.agreement || !t.settlement) throw new Error("deal is not settled");
  const tr = await store.listTranscript(dealId);
  const pkg: DisclosurePackage & { keys: Hex[] } = {
    v: 1, agreement: t.agreement, buyerSignature: sigFromJson(t.buyerSig!), sellerSignature: sigFromJson(t.sellerSig!),
    transcript: tr.map((e) => e.envelope), keys: tr.map((e) => (e.body as { key: Hex }).key),
    settlement: t.settlement.kind === "shielded"
      ? { mode: "shielded", chainId, txHash: t.settlement.txHash, blockNumber: t.settlement.blockNumber ?? 0 }
      : { mode: "public", chainId, txHash: t.settlement.txHash, kind: t.settlement.kind as "hsp" | "eip3009", paymentRequestId: t.settlement.paymentRequestId },
  };
  const box = sealToKey(auditorKey, pkg);
  await store.insertDisclosure(dealId, auditorKey, keccak256(new TextEncoder().encode(canonicalJson(box))));
  return { v: 1, ...box };
}

export interface VerifyReport { ok: boolean; dealId: string; amount: string; mode: string; checks: Record<string, boolean>; error?: string }

export async function verifyDisclosure(sealed: SealedDisclosure, auditor: TransportKeys, pub: Public, deployment: Deployment, opts: { finalized?: boolean } = {}): Promise<VerifyReport> {
  const checks: Record<string, boolean> = {};
  const pkg = openFromKey<DisclosurePackage & { keys: Hex[]; agreement: Record<string, unknown> }>(auditor, sealed);
  const a = agreementFromJson(pkg.agreement);
  const commitment = dealCommitment(a);
  const c = new Contracts(pub, deployment);
  const report = (error?: string): VerifyReport => ({ ok: !error && Object.values(checks).every(Boolean), dealId: a.dealId.toString(), amount: a.amount.toString(), mode: a.mode, checks, error });
  try {
    checks.buyerSignature = verifyAgreementSignature("buyer", a, sigFromRaw(pkg.buyerSignature));
    checks.sellerSignature = verifyAgreementSignature("seller", a, sigFromRaw(pkg.sellerSignature));
    const [bp, sp] = await Promise.all([c.passportOf(a.buyerWallet), c.passportOf(a.sellerWallet)]);
    checks.passportKeys = bp.noteKeyX === a.buyerKey[0] && bp.noteKeyY === a.buyerKey[1] && sp.noteKeyX === a.sellerKey[0] && sp.noteKeyY === a.sellerKey[1];
    // transcript: hash chain, wallet signatures, and the plaintext under each disclosed key
    const envs = pkg.transcript as Envelope[];
    verifyChain(envs);
    checks.transcriptChain = true;
    const bodies: Message[] = [];
    for (const [i, e] of envs.entries()) {
      const who = await verifyEnvelopeSignature(e);
      if (!isAddressEqual(who, a.buyerWallet) && !isAddressEqual(who, a.sellerWallet)) throw new Error("transcript signed by a third party");
      bodies.push(decryptWithKey<Message>(e, pkg.keys[i]));
    }
    checks.walletSignatures = true;
    const canon = canonicalJson(pkg.agreement);
    const sellerAccept = bodies.findIndex((b, i) => b.type === "accept" && b.agreement && canonicalJson(b.agreement) === canon && isAddressEqual(envs[i].sender, a.sellerWallet));
    const buyerAccept = bodies.findIndex((b, i) => b.type === "accept" && b.agreement && b.buyerSig && canonicalJson(b.agreement) === canon && isAddressEqual(envs[i].sender, a.buyerWallet));
    checks.bothWalletsSignedAgreement = sellerAccept > 0 && buyerAccept > sellerAccept;
    checks.transcriptRoot = sellerAccept > 0 && envs[sellerAccept].prevHash === a.transcriptRoot;
    // settlement on chain
    const s = pkg.settlement;
    const receipt = await pub.getTransactionReceipt({ hash: s.txHash });
    if (opts.finalized !== false) {
      const fin = await pub.getBlock({ blockTag: "finalized" });
      checks.finalized = fin.number !== null && fin.number >= receipt.blockNumber;
    }
    if (s.mode === "shielded") {
      checks.dealTransferred = receipt.status === "success" && receipt.logs.some((l) => {
        if (!isAddressEqual(l.address, deployment.pool)) return false;
        try { const ev = decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics }); return ev.eventName === "DealTransferred" && ev.args.dealCommitment === commitment; } catch { return false; }
      });
    } else {
      checks.paymentTransfer = receipt.status === "success" && receipt.logs.some((l) => {
        if (!isAddressEqual(l.address, deployment.asset)) return false;
        try {
          const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
          return ev.eventName === "Transfer" && isAddressEqual(ev.args.from, a.buyerWallet) && isAddressEqual(ev.args.to, a.sellerWallet) && ev.args.value >= a.amount;
        } catch { return false; }
      });
      // the record must be for *this* payment: paymentRef = tx hash (eip3009) or keccak256(payment_request_id) (hsp)
      const ref = s.kind === "hsp" ? (s.paymentRequestId ? keccak256(toHex(s.paymentRequestId)) : null) : s.txHash;
      // The record is written after the payment, so the search starts at the payment's block, paged (RPC range limit).
      const recs = await eventsInChunks((fromBlock, toBlock) => pub.getContractEvents({ address: deployment.passport, abi: supercutsPassportAbi, eventName: "PublicSettlement", fromBlock, toBlock }),
        { from: receipt.blockNumber, to: await pub.getBlockNumber(), chunk: LOOKUP_CHUNK });
      checks.publicSettlementRecorded = recs.some((r) => {
        const x = r.args as { paymentRef?: Hex; dealCommitment?: bigint; to?: Address; from?: Address };
        return x.paymentRef === ref && x.dealCommitment === commitment && isAddressEqual(x.to!, a.sellerWallet) && isAddressEqual(x.from!, a.buyerWallet);
      });
    }
    return report();
  } catch (e) {
    return report((e as Error).message);
  }
}
const sigFromRaw = (s: { R8x: bigint | string; R8y: bigint | string; S: bigint | string }) => ({ R8x: BigInt(s.R8x), R8y: BigInt(s.R8y), S: BigInt(s.S) });
