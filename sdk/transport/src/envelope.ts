// Encrypted channel (P2.6): per-message ephemeral X25519 against the recipient's static (passport) key,
// HKDF-SHA256 (info "supercuts/v1/channel"), XChaCha20-Poly1305 with the envelope header as AAD.
// Every envelope is also signed (EIP-191) by the sender's passport wallet; the transcript is a hash chain.
import { x25519 } from "@noble/curves/ed25519.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { randomBytes } from "node:crypto";
import { getAddress, isAddressEqual, recoverMessageAddress, type Account, type Address, type Hex } from "viem";
import { canonicalJson } from "@supercuts-seoul/core";

export const ZERO_HASH: Hex = `0x${"00".repeat(32)}`;
const INFO = utf8ToBytes("supercuts/v1/channel");

export interface Envelope {
  v: 1;
  dealId: string;
  seq: number;
  sender: Address;
  recipient: Address;
  epk: Hex;
  nonce: Hex;
  ciphertext: Hex;
  prevHash: Hex;
  sig: Hex;
}
export type Header = Omit<Envelope, "ciphertext" | "sig">;

export interface TransportKeys { publicKey: Hex; privateKey: Uint8Array }
export function newTransportKeys(priv: Uint8Array = new Uint8Array(randomBytes(32))): TransportKeys {
  return { privateKey: priv, publicKey: `0x${bytesToHex(x25519.getPublicKey(priv))}` };
}
const hx = (b: Uint8Array): Hex => `0x${bytesToHex(b)}`;
const unhex = (h: string) => hexToBytes(h.replace(/^0x/, ""));

function headerOf(e: Header): Header {
  return { v: e.v, dealId: e.dealId, seq: e.seq, sender: e.sender, recipient: e.recipient, epk: e.epk, nonce: e.nonce, prevHash: e.prevHash };
}
const deriveKey = (shared: Uint8Array, epk: Uint8Array, rpk: Uint8Array) => {
  const salt = new Uint8Array(64);
  salt.set(epk);
  salt.set(rpk, 32);
  return hkdf(sha256, shared, salt, INFO, 32);
};
/** What the wallet signs: sha256 of the canonical envelope without the signature. */
export const signingDigest = (e: Omit<Envelope, "sig">): Hex => hx(sha256(utf8ToBytes(canonicalJson(e))));
/** Transcript hash of a full (signed) envelope. */
export const envelopeHash = (e: Envelope): Hex => hx(sha256(utf8ToBytes(canonicalJson(e))));

/** Seals and also returns the message key, so a participant can later disclose this one message to an auditor. */
export async function sealEnvelopeWithKey(p: {
  wallet: Account; dealId: string; seq: number; prevHash: Hex; recipient: Address; recipientTransportKey: Hex; body: unknown;
}): Promise<{ envelope: Envelope; key: Hex }> {
  if (!p.wallet.signMessage) throw new Error("wallet cannot sign");
  const eph = new Uint8Array(randomBytes(32));
  const epk = x25519.getPublicKey(eph);
  const rpk = unhex(p.recipientTransportKey);
  const key = deriveKey(x25519.getSharedSecret(eph, rpk), epk, rpk);
  const nonce = new Uint8Array(randomBytes(24));
  const header: Header = { v: 1, dealId: p.dealId, seq: p.seq, sender: getAddress(p.wallet.address), recipient: getAddress(p.recipient), epk: hx(epk), nonce: hx(nonce), prevHash: p.prevHash };
  const ct = xchacha20poly1305(key, nonce, utf8ToBytes(canonicalJson(header))).encrypt(utf8ToBytes(canonicalJson(p.body)));
  const unsigned = { ...header, ciphertext: hx(ct) };
  const sig = await p.wallet.signMessage({ message: { raw: signingDigest(unsigned) } });
  return { envelope: { ...unsigned, sig }, key: hx(key) };
}
export async function sealEnvelope(p: Parameters<typeof sealEnvelopeWithKey>[0]): Promise<Envelope> {
  return (await sealEnvelopeWithKey(p)).envelope;
}
/** Decrypts with a disclosed message key (auditor side). Does not check the wallet signature. */
export function decryptWithKey<T = Record<string, unknown>>(e: Envelope, key: Hex): T {
  const pt = xchacha20poly1305(unhex(key), unhex(e.nonce), utf8ToBytes(canonicalJson(headerOf(e)))).decrypt(unhex(e.ciphertext));
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}

/** Checks the wallet signature only (no decryption): returns the recovered sender. */
export async function verifyEnvelopeSignature(e: Envelope): Promise<Address> {
  const { sig, ...unsigned } = e;
  const who = await recoverMessageAddress({ message: { raw: signingDigest(unsigned) }, signature: sig });
  if (!isAddressEqual(who, e.sender)) throw new Error("envelope signature does not match sender");
  return who;
}

export async function openEnvelope<T = Record<string, unknown>>(e: Envelope, me: { wallet: Address; transport: TransportKeys }): Promise<T> {
  return (await openEnvelopeWithKey<T>(e, me)).body;
}
export async function openEnvelopeWithKey<T = Record<string, unknown>>(e: Envelope, me: { wallet: Address; transport: TransportKeys }): Promise<{ body: T; key: Hex }> {
  if (e.v !== 1) throw new Error("bad envelope version");
  if (!isAddressEqual(e.recipient, me.wallet)) throw new Error("envelope not addressed to us");
  await verifyEnvelopeSignature(e);
  const epk = unhex(e.epk);
  const key = deriveKey(x25519.getSharedSecret(me.transport.privateKey, epk), epk, unhex(me.transport.publicKey));
  return { body: decryptWithKey<T>(e, hx(key)), key: hx(key) };
}

/** Verifies a transcript's hash chain and sequence numbers; returns the last hash (the transcript root). */
export function verifyChain(envs: Envelope[]): Hex {
  let prev = ZERO_HASH;
  envs.forEach((e, i) => {
    if (e.seq !== i + 1) throw new Error(`transcript seq ${e.seq} at position ${i + 1}`);
    if (e.prevHash !== prev) throw new Error(`transcript break at seq ${e.seq}`);
    prev = envelopeHash(e);
  });
  return prev;
}

/** Sealed box for one-shot payloads (disclosure packages): ephemeral X25519 to a static key, no wallet signature. */
export function sealToKey(recipientKey: Hex, body: unknown, label = "supercuts/v1/disclosure"): { epk: Hex; nonce: Hex; ciphertext: Hex } {
  const eph = new Uint8Array(randomBytes(32));
  const epk = x25519.getPublicKey(eph);
  const rpk = unhex(recipientKey);
  const key = hkdf(sha256, x25519.getSharedSecret(eph, rpk), epk, utf8ToBytes(label), 32);
  const nonce = new Uint8Array(randomBytes(24));
  return { epk: hx(epk), nonce: hx(nonce), ciphertext: hx(xchacha20poly1305(key, nonce, rpk).encrypt(utf8ToBytes(canonicalJson(body)))) };
}
export function openFromKey<T>(keys: TransportKeys, box: { epk: Hex; nonce: Hex; ciphertext: Hex }, label = "supercuts/v1/disclosure"): T {
  const epk = unhex(box.epk);
  const key = hkdf(sha256, x25519.getSharedSecret(keys.privateKey, epk), epk, utf8ToBytes(label), 32);
  const pt = xchacha20poly1305(key, unhex(box.nonce), unhex(keys.publicKey)).decrypt(unhex(box.ciphertext));
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}
