import type { Agreement } from "./agreement.ts";

/** Canonical JSON: sorted keys, bigints as decimal strings, no whitespace. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}
function normalize(v: unknown): unknown {
  if (typeof v === "bigint") return v.toString();
  if (Array.isArray(v)) return v.map(normalize);
  if (v instanceof Uint8Array) throw new Error("bytes not allowed in canonical JSON; hex-encode first");
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = normalize(x);
    }
    return out;
  }
  return v;
}
/** JSON with bigints as strings (non-canonical key order kept). */
export const toJson = (v: unknown): string => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

/** Agreement <-> plain JSON. Bigint fields are listed explicitly. */
export function agreementToJson(a: Agreement): Record<string, unknown> {
  return JSON.parse(canonicalJson(a));
}
export function agreementFromJson(o: Record<string, unknown>): Agreement {
  const s = (k: string) => String(o[k]);
  const key = (k: string) => (o[k] as string[]).map(BigInt) as [bigint, bigint];
  return {
    dealId: BigInt(s("dealId")), revision: Number(o.revision), transcriptRoot: s("transcriptRoot") as `0x${string}`,
    serviceDigest: s("serviceDigest") as `0x${string}`, settlementNonce: s("settlementNonce") as `0x${string}`,
    asset: s("asset") as `0x${string}`, amount: BigInt(s("amount")), blinding: BigInt(s("blinding")),
    buyerKey: key("buyerKey"), sellerKey: key("sellerKey"), recipientSpendTag: BigInt(s("recipientSpendTag")),
    expiry: BigInt(s("expiry")), mode: s("mode") as Agreement["mode"], chainId: Number(o.chainId),
    pool: s("pool") as `0x${string}`, verifierVersion: Number(o.verifierVersion),
    buyerWallet: s("buyerWallet") as `0x${string}`, sellerWallet: s("sellerWallet") as `0x${string}`, serviceId: s("serviceId"),
  };
}
