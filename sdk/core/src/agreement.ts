import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { domain, eddsaSign, eddsaVerify, limbs, paymentSalt, poseidon, type BabyJubKey, type EdDsaSignature } from "./hash.ts";
import { canonicalJson } from "./canonical.ts";

export type PaymentMode = "shielded" | "public";
export type Hex = `0x${string}`;

/** The full agreement. Every field except mode/service/wallets is an input of the transfer circuit. */
export interface Agreement {
  dealId: bigint; // u128
  revision: number; // u32 >= 1
  transcriptRoot: Hex; // sha256
  serviceDigest: Hex; // sha256(canonical service description)
  settlementNonce: Hex; // 256-bit random
  asset: Hex;
  amount: bigint; // base units
  blinding: bigint; // non-zero field element
  buyerKey: BabyJubKey;
  sellerKey: BabyJubKey;
  recipientSpendTag: bigint; // 0 in public mode
  expiry: bigint; // unix seconds
  mode: PaymentMode;
  chainId: number;
  pool: Hex;
  verifierVersion: number;
  buyerWallet: Hex;
  sellerWallet: Hex;
  serviceId: string;
}

export interface DealTerms {
  serviceId: string;
  amount: bigint;
  mode: PaymentMode;
  expiry: bigint;
}

export const agreementDomain = (a: Agreement): bigint => domain({ chainId: a.chainId, pool: a.pool, verifierVersion: a.verifierVersion });

/** Payment-note salt: Poseidon(2009, domain, settlementNonce). Lets the seller rebuild the note from the agreement alone. */
export const agreementPaymentSalt = (a: Agreement): bigint => paymentSalt(agreementDomain(a), a.settlementNonce);

export function dealCommitment(a: Agreement): bigint {
  const dom = agreementDomain(a);
  const [tLo, tHi] = limbs(a.transcriptRoot);
  const [sLo, sHi] = limbs(a.serviceDigest);
  const [nLo, nHi] = limbs(a.settlementNonce);
  const termsA = poseidon([2001n, dom, a.dealId, BigInt(a.revision), tLo, tHi]);
  const termsB = poseidon([sLo, sHi, nLo, nHi, BigInt(a.asset), a.amount]);
  const termsC = poseidon([...a.buyerKey, ...a.sellerKey, a.recipientSpendTag, agreementPaymentSalt(a)]);
  return poseidon([2002n, termsA, termsB, termsC, a.blinding, a.expiry]);
}
export function dealNullifier(a: Agreement): bigint {
  const [nLo, nHi] = limbs(a.settlementNonce);
  return poseidon([2003n, agreementDomain(a), ...a.buyerKey, nLo, nHi]);
}

export type SignerRole = "buyer" | "seller";
export const agreementMessage = (role: SignerRole, a: Agreement): bigint =>
  poseidon([role === "buyer" ? 2004n : 2005n, agreementDomain(a), dealCommitment(a)]);
export const signAgreement = (priv: Uint8Array, role: SignerRole, a: Agreement): EdDsaSignature =>
  eddsaSign(priv, agreementMessage(role, a));
export const verifyAgreementSignature = (role: SignerRole, a: Agreement, sig: EdDsaSignature): boolean =>
  eddsaVerify(role === "buyer" ? a.buyerKey : a.sellerKey, agreementMessage(role, a), sig);

export const sha256Hex = (s: string | Uint8Array): Hex =>
  `0x${bytesToHex(sha256(typeof s === "string" ? utf8ToBytes(s) : s))}`;

export interface ServiceDescription {
  id: string;
  name: string;
  description: string;
  deliverable: string;
}
export const serviceDigest = (s: ServiceDescription): Hex => sha256Hex(canonicalJson(s));

export function validateAgreement(a: Agreement): void {
  if (a.revision < 1 || a.revision > 0xffffffff) throw new Error("bad revision");
  if (a.dealId <= 0n || a.dealId >= 2n ** 128n) throw new Error("bad dealId");
  if (a.amount <= 0n || a.amount >= 2n ** 128n) throw new Error("bad amount");
  if (a.blinding === 0n) throw new Error("zero blinding");
  if (a.mode === "public" && a.recipientSpendTag !== 0n) throw new Error("public mode needs recipientSpendTag 0");
  if (a.mode === "shielded" && a.recipientSpendTag === 0n) throw new Error("shielded mode needs a spend tag");
}
