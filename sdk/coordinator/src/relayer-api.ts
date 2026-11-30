// Client for the relayer service (P2.7). /relay/claim, /relay/transfer and /relay/withdraw carry no identity (D-27).
import type { Account, Address, Hex } from "viem";
import type { ProofCalldata } from "@supercuts-seoul/shielded";
import type { Authorization } from "@supercuts-seoul/evm";
import { toJson } from "@supercuts-seoul/core";

export type ProofJson = { a: string[]; b: string[][]; c: string[]; input: string[] };
export const proofToJson = (p: ProofCalldata): ProofJson => JSON.parse(toJson(p));
export interface Eip3009Request { authorization: Record<string, string>; signature: Hex; target: { kind: "vault"; commitment: string; amount: string } | { kind: "seller"; handle: string } }
export interface SignedRequest<T> { payload: T; signer: Address; signature: Hex; expiresAt: number; nonce: string }
export interface RegisterPayload {
  owner: Address; handle: string; wallet: Address; transportKey: Hex; noteKeyX: string; noteKeyY: string; endpoint: string;
  policy: { perDealLimit: string; dailyLimit: string; minCounterpartyTier: number; shieldedAbove: string; allowPublic: boolean };
}
export interface PublicSettlementPayload { kind: "hsp" | "eip3009"; txHash: Hex; paymentRequestId?: string; dealCommitment: string; amount: string; buyer: Address }

export class RelayerError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(`relayer ${status}: ${String(body.error ?? JSON.stringify(body))}`);
    this.status = status;
    this.body = body;
  }
}

export interface RelayerApi {
  health(): Promise<Record<string, unknown>>;
  eip3009(r: Eip3009Request): Promise<{ txHash: Hex }>;
  claim(p: ProofCalldata): Promise<{ txHash: Hex }>;
  transfer(p: ProofCalldata): Promise<{ txHash: Hex }>;
  withdraw(p: ProofCalldata): Promise<{ txHash: Hex }>;
  register(r: SignedRequest<RegisterPayload>): Promise<{ txHash: Hex }>;
  publicSettlement(r: SignedRequest<PublicSettlementPayload>): Promise<{ txHash: Hex | null }>;
}

/** What gets signed for identity-bound requests (EIP-191 personal_sign of this string). */
export const signedRequestMessage = (action: string, r: Omit<SignedRequest<unknown>, "signature" | "signer">): string =>
  `supercuts/v1/${action}\n${toJson({ payload: r.payload, expiresAt: r.expiresAt, nonce: r.nonce })}`;
export async function signRequest<T>(action: string, account: Account, payload: T, ttlSeconds = 300): Promise<SignedRequest<T>> {
  if (!account.signMessage) throw new Error("account cannot sign");
  const base = { payload, expiresAt: Math.floor(Date.now() / 1000) + ttlSeconds, nonce: crypto.randomUUID() };
  return { ...base, signer: account.address, signature: await account.signMessage({ message: signedRequestMessage(action, base) }) };
}

export class HttpRelayer implements RelayerApi {
  readonly base: string;
  constructor(base: string) {
    this.base = base.replace(/\/$/, "");
  }
  private async post<T>(path: string, body: unknown): Promise<T> {
    const r = await fetch(`${this.base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: toJson(body), signal: AbortSignal.timeout(60_000) });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new RelayerError(r.status, j);
    return j as T;
  }
  /** Render free tier sleeps: retry /health with backoff before the first call (D-7). */
  async health(retries = 6): Promise<Record<string, unknown>> {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${this.base}/health`, { signal: AbortSignal.timeout(20_000) });
        if (r.ok) return (await r.json()) as Record<string, unknown>;
        if (i >= retries) throw new Error(`relayer health HTTP ${r.status}`);
      } catch (e) {
        if (i >= retries) throw e;
      }
      await new Promise((res) => setTimeout(res, 500 * 2 ** i));
    }
  }
  eip3009(r: Eip3009Request) { return this.post<{ txHash: Hex }>("/relay/eip3009", r); }
  claim(p: ProofCalldata) { return this.post<{ txHash: Hex }>("/relay/claim", { proof: proofToJson(p) }); }
  transfer(p: ProofCalldata) { return this.post<{ txHash: Hex }>("/relay/transfer", { proof: proofToJson(p) }); }
  withdraw(p: ProofCalldata) { return this.post<{ txHash: Hex }>("/relay/withdraw", { proof: proofToJson(p) }); }
  register(r: SignedRequest<RegisterPayload>) { return this.post<{ txHash: Hex }>("/passports", r); }
  publicSettlement(r: SignedRequest<PublicSettlementPayload>) { return this.post<{ txHash: Hex | null }>("/public-settlements", r); }
}
export const authorizationToJson = (a: Authorization): Record<string, string> => JSON.parse(toJson(a));
