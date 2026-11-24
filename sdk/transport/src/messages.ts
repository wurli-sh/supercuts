// The only message types on the channel (no free text, erebus scope rule). Amounts are decimal strings.
import type { EdDsaSignature, PaymentMode } from "@supercuts/core";

export type Sig = { R8x: string; R8y: string; S: string };
export type Message =
  | { type: "offer"; revision: number; serviceId: string; amount: string; mode: PaymentMode; expiry: string }
  | { type: "counter"; revision: number; amount: string; mode: PaymentMode; expiry: string }
  | { type: "accept"; revision: number; agreement?: Record<string, unknown>; sellerSig?: Sig; buyerSig?: Sig }
  | { type: "reject"; reason: string }
  | { type: "note-delivery"; kind: "shielded" | "hsp" | "eip3009"; txHash: string; flowId?: string; paymentRequestId?: string }
  | { type: "delivery"; artifact: unknown };
export type MessageType = Message["type"];

export const sigToJson = (s: EdDsaSignature): Sig => ({ R8x: s.R8x.toString(), R8y: s.R8y.toString(), S: s.S.toString() });
export const sigFromJson = (s: Sig): EdDsaSignature => ({ R8x: BigInt(s.R8x), R8y: BigInt(s.R8y), S: BigInt(s.S) });

const TYPES: MessageType[] = ["offer", "counter", "accept", "reject", "note-delivery", "delivery"];
export function assertMessage(m: unknown): asserts m is Message {
  const t = (m as { type?: string })?.type;
  if (!TYPES.includes(t as MessageType)) throw new Error(`unknown message type ${t}`);
  const o = m as Record<string, unknown>;
  const dec = (k: string) => { if (typeof o[k] !== "string" || !/^\d+$/.test(o[k] as string)) throw new Error(`${t}.${k} must be a decimal string`); };
  if (t === "offer" || t === "counter") {
    dec("amount"); dec("expiry");
    if (o.mode !== "shielded" && o.mode !== "public") throw new Error("bad mode");
    if (!Number.isInteger(o.revision) || (o.revision as number) < 1) throw new Error("bad revision");
  }
  if (t === "offer" && (typeof o.serviceId !== "string" || !/^[a-z0-9-]{1,40}$/.test(o.serviceId))) throw new Error("offer.serviceId");
  // free text never crosses the channel: a reason is a short code
  if (t === "reject" && (typeof o.reason !== "string" || !/^[A-Za-z0-9 ._:-]{1,80}$/.test(o.reason))) throw new Error("reject.reason must be a short code");
  if (t === "delivery" && JSON.stringify(o.artifact ?? null).length > 64_000) throw new Error("delivery artifact too large");
  if (t === "note-delivery" && !/^0x[0-9a-fA-F]{64}$/.test(String(o.txHash))) throw new Error("note-delivery.txHash");
}
