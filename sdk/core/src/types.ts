import type { Hex, PaymentMode } from "./agreement.ts";
import type { EdDsaSignature } from "./hash.ts";

export interface AgentIdentity {
  handle: string;
  wallet: Hex;
  owner: Hex;
  tier: number;
  transportKey: Hex; // X25519 public key, 32 bytes
  noteKey: [bigint, bigint];
  endpoint: string;
}
export type OperationRef = string;
export type Role = "buyer" | "seller" | "auditor";

/** What a participant hands an auditor for one deal (encrypted to the auditor's X25519 key on the wire). */
export interface DisclosurePackage {
  v: 1;
  agreement: Record<string, unknown>; // canonical agreement JSON
  buyerSignature: EdDsaSignature;
  sellerSignature: EdDsaSignature;
  transcript: unknown[]; // signed envelopes, in order
  settlement:
    | { mode: "shielded"; chainId: number; txHash: Hex; blockNumber: number }
    | { mode: "public"; chainId: number; txHash: Hex; kind: "hsp" | "eip3009"; paymentRequestId?: string; recordTxHash?: Hex };
}
export type { PaymentMode };
