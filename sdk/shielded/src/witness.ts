// Witness inputs for the three circuits, in the exact signal names of circuits/*.circom.
import {
  agreementDomain, agreementPaymentSalt, dealCommitment, dealNullifier, limbs, noteCommitment, noteNullifier, domain,
  type Agreement, type EdDsaSignature,
} from "@supercuts-seoul/core";
import type { MerkleTree } from "./merkle.ts";
import type { OwnedNote } from "./notes.ts";

export type CircuitInput = Record<string, bigint | bigint[]>;

export function buildDepositInput(n: OwnedNote): CircuitInput {
  return {
    chainId: n.chainId as bigint, contractAddress: BigInt(n.pool), verifierVersion: BigInt(n.verifierVersion), asset: BigInt(n.asset),
    amount: n.amount, noteCommitment: noteCommitment(n), ownerAx: n.ownerAx, ownerAy: n.ownerAy, spendTag: n.spendTag, salt: n.salt,
    privateChainId: BigInt(n.chainId), privateContractAddress: BigInt(n.pool), privateVerifierVersion: BigInt(n.verifierVersion),
  };
}

export function buildTransferInput(p: {
  agreement: Agreement; buyerSig: EdDsaSignature; sellerSig: EdDsaSignature;
  input: OwnedNote; inputLeafIndex: number; tree: MerkleTree; change: OwnedNote;
}): CircuitInput {
  const a = p.agreement;
  if (p.input.amount < a.amount) throw new Error("input note smaller than the deal");
  if (p.change.amount !== p.input.amount - a.amount) throw new Error("change must equal input - amount");
  if (p.input.ownerAx !== a.buyerKey[0] || p.input.ownerAy !== a.buyerKey[1]) throw new Error("input note not owned by the buyer key");
  const path = p.tree.path(p.inputLeafIndex);
  if (p.tree.layers[0][p.inputLeafIndex] !== noteCommitment(p.input)) throw new Error("input note not at that leaf");
  const [tLo, tHi] = limbs(a.transcriptRoot);
  const [sLo, sHi] = limbs(a.serviceDigest);
  const [nLo, nHi] = limbs(a.settlementNonce);
  const paySalt = agreementPaymentSalt(a);
  const payment = noteCommitment({
    chainId: a.chainId, pool: a.pool, verifierVersion: a.verifierVersion, asset: a.asset, amount: a.amount,
    ownerAx: a.sellerKey[0], ownerAy: a.sellerKey[1], spendTag: a.recipientSpendTag, salt: paySalt,
  });
  return {
    chainId: BigInt(a.chainId), contractAddress: BigInt(a.pool), verifierVersion: BigInt(a.verifierVersion), asset: BigInt(a.asset),
    dealCommitment: dealCommitment(a), dealNullifier: dealNullifier(a), root: path.root,
    inputNullifier: noteNullifier(agreementDomain(a), p.input.spendSecret, noteCommitment(p.input)),
    paymentCommitment: payment, changeCommitment: noteCommitment(p.change), expiry: a.expiry,
    dealId: a.dealId, revision: BigInt(a.revision), transcriptRootLo: tLo, transcriptRootHi: tHi, serviceDigestLo: sLo, serviceDigestHi: sHi,
    settlementNonceLo: nLo, settlementNonceHi: nHi, amount: a.amount, blinding: a.blinding,
    buyerAx: a.buyerKey[0], buyerAy: a.buyerKey[1], sellerAx: a.sellerKey[0], sellerAy: a.sellerKey[1], recipientSpendTag: a.recipientSpendTag,
    buyerR8x: p.buyerSig.R8x, buyerR8y: p.buyerSig.R8y, buyerS: p.buyerSig.S,
    sellerR8x: p.sellerSig.R8x, sellerR8y: p.sellerSig.R8y, sellerS: p.sellerSig.S,
    inputAmount: p.input.amount, inputSalt: p.input.salt, inputSpendSecret: p.input.spendSecret,
    pathElements: path.pathElements, pathIndices: path.pathIndices,
    changeAmount: p.change.amount, changeSpendTag: p.change.spendTag, changeSpendSecret: p.change.spendSecret, changeSalt: p.change.salt,
  };
}

/** D-24: always produces a change note (possibly of amount 0) owned by the same key. */
export function buildWithdrawInput(p: { note: OwnedNote; leafIndex: number; tree: MerkleTree; amount: bigint; recipient: string; change: OwnedNote }): CircuitInput {
  const n = p.note;
  if (p.amount <= 0n || p.amount > n.amount) throw new Error("bad withdraw amount");
  if (p.change.amount !== n.amount - p.amount) throw new Error("change must equal note - amount");
  if (p.change.ownerAx !== n.ownerAx || p.change.ownerAy !== n.ownerAy) throw new Error("change must stay with the note owner");
  if (p.tree.layers[0][p.leafIndex] !== noteCommitment(n)) throw new Error("note not at that leaf");
  const path = p.tree.path(p.leafIndex);
  const recipient = BigInt(p.recipient);
  return {
    chainId: BigInt(n.chainId), contractAddress: BigInt(n.pool), verifierVersion: BigInt(n.verifierVersion), asset: BigInt(n.asset),
    root: path.root, noteNullifier: noteNullifier(domain(n), n.spendSecret, noteCommitment(n)), recipient, amount: p.amount,
    changeCommitment: noteCommitment(p.change), ownerAx: n.ownerAx, ownerAy: n.ownerAy, spendSecret: n.spendSecret, salt: n.salt,
    pathElements: path.pathElements, pathIndices: path.pathIndices, privateChainId: BigInt(n.chainId), privateContractAddress: BigInt(n.pool),
    privateVerifierVersion: BigInt(n.verifierVersion), privateRecipient: recipient, noteAmount: n.amount, changeAmount: p.change.amount,
    changeSpendSecret: p.change.spendSecret, changeSalt: p.change.salt,
  };
}
