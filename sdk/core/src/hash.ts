// Poseidon formulas, exactly as the circuits compute them (tags 2001-2011).
import { buildEddsa } from "circomlibjs";
import { randomBytes } from "node:crypto";

export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

type Eddsa = {
  poseidon(xs: bigint[]): unknown;
  prv2pub(priv: Uint8Array): [unknown, unknown];
  signPoseidon(priv: Uint8Array, msg: unknown): { R8: [unknown, unknown]; S: bigint };
  verifyPoseidon(msg: unknown, sig: { R8: [unknown, unknown]; S: bigint }, pub: [unknown, unknown]): boolean;
  babyJub: { F: { toObject(x: unknown): bigint; e(x: bigint): unknown } };
};
let eddsa: Eddsa | undefined;

/** Must be awaited once before any hash function is used. */
export async function initCrypto(): Promise<void> {
  if (!eddsa) eddsa = (await buildEddsa()) as Eddsa;
}
function ctx(): Eddsa {
  if (!eddsa) throw new Error("initCrypto() not awaited");
  return eddsa;
}
export function poseidon(xs: bigint[]): bigint {
  const e = ctx();
  return e.babyJub.F.toObject(e.poseidon(xs));
}

export function randomField(): bigint {
  for (;;) {
    const v = BigInt(`0x${randomBytes(32).toString("hex")}`) % FIELD;
    if (v !== 0n) return v;
  }
}
export const randomU128 = (): bigint => BigInt(`0x${randomBytes(16).toString("hex")}`);
export const randomBytes32 = (): `0x${string}` => `0x${randomBytes(32).toString("hex")}`;

/** A 32-byte hex value split into two 128-bit limbs: [first 16 bytes, last 16 bytes] (circuit order). */
export function limbs(hex32: string): [bigint, bigint] {
  const h = hex32.replace(/^0x/, "").padStart(64, "0");
  if (h.length !== 64) throw new Error("expected 32 bytes");
  return [BigInt(`0x${h.slice(0, 32)}`), BigInt(`0x${h.slice(32)}`)];
}

export interface PoolDomain {
  chainId: bigint | number;
  pool: string; // address
  verifierVersion: bigint | number;
}
export const domain = (d: PoolDomain): bigint => poseidon([BigInt(d.chainId), BigInt(d.pool), BigInt(d.verifierVersion)]);
export const spendTag = (secret: bigint): bigint => poseidon([2006n, secret]);

export interface NoteOpening extends PoolDomain {
  asset: string;
  amount: bigint;
  ownerAx: bigint;
  ownerAy: bigint;
  spendTag: bigint;
  salt: bigint;
}
export const noteCommitment = (n: NoteOpening): bigint =>
  poseidon([2010n, domain(n), BigInt(n.asset), n.amount, n.ownerAx, n.ownerAy, n.spendTag, n.salt]);
export const noteNullifier = (dom: bigint, secret: bigint, commitment: bigint): bigint =>
  poseidon([2011n, dom, secret, commitment]);
export const paymentSalt = (dom: bigint, settlementNonce: string): bigint => poseidon([2009n, dom, ...limbs(settlementNonce)]);

// ---- BabyJub EdDSA (agreement signatures) ----
export type BabyJubKey = [bigint, bigint];
export interface EdDsaSignature { R8x: bigint; R8y: bigint; S: bigint }
export function babyJubPublicKey(priv: Uint8Array): BabyJubKey {
  const e = ctx();
  const [x, y] = e.prv2pub(priv);
  return [e.babyJub.F.toObject(x), e.babyJub.F.toObject(y)];
}
export function eddsaSign(priv: Uint8Array, message: bigint): EdDsaSignature {
  const e = ctx();
  const s = e.signPoseidon(priv, e.babyJub.F.e(message));
  return { R8x: e.babyJub.F.toObject(s.R8[0]), R8y: e.babyJub.F.toObject(s.R8[1]), S: s.S };
}
export function eddsaVerify(pub: BabyJubKey, message: bigint, sig: EdDsaSignature): boolean {
  const e = ctx();
  const F = e.babyJub.F;
  try {
    return e.verifyPoseidon(F.e(message), { R8: [F.e(sig.R8x), F.e(sig.R8y)], S: sig.S }, [F.e(pub[0]), F.e(pub[1])]);
  } catch {
    return false;
  }
}
