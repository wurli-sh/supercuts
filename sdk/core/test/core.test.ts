import { beforeAll, describe, expect, it } from "vitest";
import kat from "./fixtures/kat.json" with { type: "json" };
import poseidonKat from "./fixtures/poseidon.json" with { type: "json" };
import {
  agreementFromJson, agreementToJson, babyJubPublicKey, canonicalJson, dealCommitment, dealNullifier, domain,
  formatUnits, initCrypto, isFixedAmount, limbs, noteCommitment, noteNullifier, parseUnits, poseidon, signAgreement,
  smallestFixedAtLeast, spendTag, verifyAgreementSignature, agreementPaymentSalt, sha256Hex, serviceDigest, validateAgreement,
  type Agreement,
} from "../src/index.ts";

const hexBytes = (h: string) => Uint8Array.from(Buffer.from(h, "hex"));
let agreement: Agreement;
const T = kat.inputs.transfer;

beforeAll(async () => {
  await initCrypto();
  agreement = agreementFromJson({
    ...kat.agreement, mode: "shielded", buyerWallet: `0x${"aa".repeat(20)}`, sellerWallet: `0x${"bb".repeat(20)}`, serviceId: "svc",
  });
});

describe("poseidon", () => {
  it("matches the pinned poseidon(2) vectors", () => {
    for (const v of poseidonKat.vectors) expect(poseidon(v.inputs.map(BigInt)).toString()).toBe(v.output);
  });
  it("requires init", async () => {
    // already initialised: idempotent
    await initCrypto();
    expect(poseidon([1n, 2n])).toBeTypeOf("bigint");
  });
});

describe("circuit formulas (known-answer from the witness scenario)", () => {
  it("domain", () => {
    expect(domain({ chainId: agreement.chainId, pool: agreement.pool, verifierVersion: agreement.verifierVersion }).toString()).toBe(kat.domain);
  });
  it("deposit note commitment and spend tag", () => {
    const d = kat.inputs.deposit;
    const c = noteCommitment({
      chainId: BigInt(d.chainId), pool: `0x${BigInt(d.contractAddress).toString(16)}`, verifierVersion: BigInt(d.verifierVersion),
      asset: `0x${BigInt(d.asset).toString(16)}`, amount: BigInt(d.amount), ownerAx: BigInt(d.ownerAx), ownerAy: BigInt(d.ownerAy),
      spendTag: BigInt(d.spendTag), salt: BigInt(d.salt),
    });
    expect(c.toString()).toBe(kat.expected.depositCommitment);
    expect(spendTag(BigInt(T.inputSpendSecret)).toString()).toBe(d.spendTag);
  });
  it("input nullifier", () => {
    expect(noteNullifier(BigInt(kat.domain), BigInt(T.inputSpendSecret), BigInt(kat.expected.depositCommitment)).toString())
      .toBe(kat.expected.inputNullifier);
  });
  it("deal commitment and nullifier", () => {
    expect(dealCommitment(agreement).toString()).toBe(kat.expected.dealCommitment);
    expect(dealNullifier(agreement).toString()).toBe(kat.expected.dealNullifier);
  });
  it("payment note derives from the agreement alone", () => {
    const pay = noteCommitment({
      chainId: agreement.chainId, pool: agreement.pool, verifierVersion: agreement.verifierVersion, asset: agreement.asset,
      amount: agreement.amount, ownerAx: agreement.sellerKey[0], ownerAy: agreement.sellerKey[1],
      spendTag: agreement.recipientSpendTag, salt: agreementPaymentSalt(agreement),
    });
    expect(pay.toString()).toBe(kat.expected.paymentCommitment);
  });
  it("EdDSA agreement signatures match the circuit vectors and verify", () => {
    const bs = signAgreement(hexBytes(kat.buyerPriv), "buyer", agreement);
    const ss = signAgreement(hexBytes(kat.sellerPriv), "seller", agreement);
    expect(bs.S.toString()).toBe(kat.expected.buyerSig.S);
    expect(ss.R8x.toString()).toBe(kat.expected.sellerSig.R8x);
    expect(babyJubPublicKey(hexBytes(kat.buyerPriv)).map(String)).toEqual(kat.agreement.buyerKey);
    expect(verifyAgreementSignature("buyer", agreement, bs)).toBe(true);
    expect(verifyAgreementSignature("seller", agreement, bs)).toBe(false);
    expect(verifyAgreementSignature("buyer", { ...agreement, amount: agreement.amount + 1n }, bs)).toBe(false);
  });
});

describe("encoding", () => {
  it("canonical JSON sorts keys and stringifies bigints", () => {
    expect(canonicalJson({ b: 2n, a: [1n, { d: 1, c: undefined }] })).toBe('{"a":["1",{"d":1}],"b":"2"}');
    expect(() => canonicalJson({ x: new Uint8Array(1) })).toThrow();
  });
  it("agreement JSON round-trips", () => {
    expect(agreementFromJson(agreementToJson(agreement))).toEqual(agreement);
  });
  it("limbs", () => {
    expect(limbs(`0x${"00".repeat(15)}01${"00".repeat(15)}02`)).toEqual([1n, 2n]);
    expect(() => limbs("0x1234".padEnd(70, "0"))).toThrow();
  });
  it("sha256 + service digest are stable", () => {
    expect(sha256Hex("abc")).toBe("0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(serviceDigest({ id: "a", name: "b", description: "c", deliverable: "d" }))
      .toBe(sha256Hex('{"deliverable":"d","description":"c","id":"a","name":"b"}'));
  });
  it("validates agreements", () => {
    expect(() => validateAgreement(agreement)).not.toThrow();
    expect(() => validateAgreement({ ...agreement, mode: "public" })).toThrow(/public/);
    expect(() => validateAgreement({ ...agreement, recipientSpendTag: 0n })).toThrow(/spend tag/);
    expect(() => validateAgreement({ ...agreement, blinding: 0n })).toThrow();
    expect(() => validateAgreement({ ...agreement, amount: 0n })).toThrow();
    expect(() => validateAgreement({ ...agreement, revision: 0 })).toThrow();
    expect(() => validateAgreement({ ...agreement, dealId: 0n })).toThrow();
  });
});

describe("amounts", () => {
  it("fixed amounts", () => {
    expect(isFixedAmount(5_000_000n)).toBe(true);
    expect(isFixedAmount(37_000_000n)).toBe(false);
    expect(smallestFixedAtLeast(3_700_000n)).toBe(5_000_000n);
    expect(smallestFixedAtLeast(101_000_000n)).toBeUndefined();
  });
  it("parse/format", () => {
    expect(parseUnits("3.7")).toBe(3_700_000n);
    expect(formatUnits(3_700_000n)).toBe("3.7");
    expect(formatUnits(5_000_000n)).toBe("5");
    expect(() => parseUnits("1.1234567")).toThrow();
  });
});
