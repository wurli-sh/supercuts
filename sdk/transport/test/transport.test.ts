import { describe, expect, it } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import {
  a2aServer, assertMessage, decryptWithKey, openEnvelopeWithKey, sealEnvelopeWithKey, envelopeHash, newTransportKeys, openEnvelope, openFromKey, sealEnvelope, sealToKey, verifyChain, ZERO_HASH,
  type A2AHandler, type Envelope,
} from "../src/index.ts";

const buyer = privateKeyToAccount(generatePrivateKey());
const seller = privateKeyToAccount(generatePrivateKey());
const bT = newTransportKeys(), sT = newTransportKeys();

describe("envelopes", () => {
  it("seal -> open, hash chain, tamper rejection", async () => {
    const e1 = await sealEnvelope({ wallet: buyer, dealId: "d", seq: 1, prevHash: ZERO_HASH, recipient: seller.address, recipientTransportKey: sT.publicKey, body: { type: "offer", amount: "40" } });
    expect(await openEnvelope(e1, { wallet: seller.address, transport: sT })).toEqual({ type: "offer", amount: "40" });
    const e2 = await sealEnvelope({ wallet: seller, dealId: "d", seq: 2, prevHash: envelopeHash(e1), recipient: buyer.address, recipientTransportKey: bT.publicKey, body: { type: "counter" } });
    expect(verifyChain([e1, e2])).toBe(envelopeHash(e2));
    const withKey = await sealEnvelopeWithKey({ wallet: buyer, dealId: "d", seq: 1, prevHash: ZERO_HASH, recipient: seller.address, recipientTransportKey: sT.publicKey, body: { a: 1 } });
    expect(decryptWithKey(withKey.envelope, withKey.key)).toEqual({ a: 1 });
    expect((await openEnvelopeWithKey(withKey.envelope, { wallet: seller.address, transport: sT })).key).toBe(withKey.key);
    expect(() => verifyChain([e2, e1])).toThrow();
    // wrong recipient key / wrong recipient
    await expect(openEnvelope(e1, { wallet: seller.address, transport: bT })).rejects.toThrow();
    await expect(openEnvelope(e1, { wallet: buyer.address, transport: sT })).rejects.toThrow(/not addressed/);
    // tampered header (seq) breaks the wallet signature; forged sender too
    await expect(openEnvelope({ ...e1, seq: 3 }, { wallet: seller.address, transport: sT })).rejects.toThrow(/signature/);
    await expect(openEnvelope({ ...e1, sender: seller.address } as Envelope, { wallet: seller.address, transport: sT })).rejects.toThrow(/signature/);
    // tampered ciphertext fails decryption even with a re-signed envelope
    const flipped = { ...e1, ciphertext: (e1.ciphertext.slice(0, -2) + (e1.ciphertext.endsWith("00") ? "01" : "00")) as `0x${string}` };
    await expect(openEnvelope(flipped, { wallet: seller.address, transport: sT })).rejects.toThrow();
  });
  it("sealed box for disclosures", () => {
    const aud = newTransportKeys();
    const box = sealToKey(aud.publicKey, { secret: "x" });
    expect(openFromKey(aud, box)).toEqual({ secret: "x" });
    expect(() => openFromKey(newTransportKeys(), box)).toThrow();
  });
  it("message validation", () => {
    expect(() => assertMessage({ type: "chat", text: "hi" })).toThrow();
    expect(() => assertMessage({ type: "offer", revision: 1, serviceId: "s", amount: "1.5", mode: "shielded", expiry: "1" })).toThrow();
    expect(() => assertMessage({ type: "offer", revision: 1, serviceId: "s", amount: "15", mode: "shielded", expiry: "1" })).not.toThrow();
    expect(() => assertMessage({ type: "note-delivery", kind: "shielded", txHash: "0x12" })).toThrow();
  });
  it("a2aServer routes", async () => {
    const h: A2AHandler = {
      card: async () => ({ handle: "h" }) as never,
      receive: async () => ({ status: 202, poll: "abcdefgh12" }),
      poll: async () => ({ status: 404, error: "x" }),
    };
    expect((await a2aServer(h, { method: "GET", path: "/.well-known/agent-card.json" })).json).toEqual({ handle: "h" });
    expect((await a2aServer(h, { method: "POST", path: "/a2a", body: {} })).status).toBe(202);
    expect((await a2aServer(h, { method: "GET", path: "/a2a/poll/abcdefgh12" })).status).toBe(404);
    expect((await a2aServer(h, { method: "GET", path: "/nope" })).status).toBe(404);
    expect((await a2aServer({ ...h, receive: async () => { throw new Error("boom"); } }, { method: "POST", path: "/a2a" })).status).toBe(400);
  });
});
