// HSP Agentic Payment client (D-14), written from the HSP guide's tool list and call order:
// create_order -> get_order (check pay_to) -> prepare_payment (check pay_to, payer, amount, EIP-712) -> sign ->
// finalize_payment -> submit_payment -> query_payment until payment-safe | payment-finalized | payment-failed.
import { getAddress, isAddressEqual, type Account, type Address, type Hex } from "viem";
import { MAX_HSP_FEE } from "@supercuts-seoul/core";
import type { ToolCaller } from "./caller.ts";

// HSP groups and attributes a team's payments by merchant_name; the owner confirmed this value on 2026-11-27.
export const MERCHANT_NAME = "supercuts-seoul";
export const FINAL_OK = ["payment-safe", "payment-finalized"];
export const FINAL_BAD = ["payment-failed"];

export interface TokenChoice { network: string; chainId: number; address: Address; coin: string; protocol: "eip3009" | "permit2"; decimals: number }
export interface Prepared {
  eip712: { domain: Record<string, unknown>; types: Record<string, unknown>; primaryType: string; message: Record<string, unknown> };
  cart_hash: string; token_total_raw: string; quote_expires_at: string; pay_to: string; payer: string; payment_request_id: string;
  payment_payload: unknown; payment_mandate_contents: unknown;
}
export interface PaymentStatus { status: string; txHash?: Hex; attributionVerified?: boolean; reason?: string }

const pick = (o: Record<string, unknown>, ...k: string[]): unknown => {
  for (const n of k) if (o[n] != null) return o[n];
  for (const nest of ["payment", "order", "data"]) {
    const v = o[nest] as Record<string, unknown> | undefined;
    if (v) for (const n of k) if (v[n] != null) return v[n];
  }
  return undefined;
};

/** Reads get_chain_config and returns the one enabled EIP-3009 token on the chain (never chosen from memory). */
export function resolveToken(config: Record<string, unknown>, chainId: number, coin?: string): TokenChoice {
  const networks = (config.networks ?? []) as { chain_id: number | string; name: string }[];
  const tokens = (config.tokens ?? []) as Record<string, unknown>[];
  const opts = tokens.filter((t) => Number(t.chain_id) === chainId && t.payment_protocol === "eip3009" && (!coin || t.symbol === coin)).map((t) => ({
    network: networks.find((n) => Number(n.chain_id) === chainId)?.name ?? "", chainId, address: getAddress(String(t.address)), coin: String(t.symbol),
    protocol: "eip3009" as const, decimals: Number(t.decimals),
  })).filter((o) => o.network);
  if (opts.length !== 1) throw new Error(`get_chain_config lists ${opts.length} eip3009 tokens on chain ${chainId}${coin ? ` for ${coin}` : ""}`);
  return opts[0];
}

export interface PayHooks {
  /** Called right after create_order, before anything else: journal the flow id (journal-before-broadcast). */
  onOrder?(o: { flowId: string; paymentRequestId: string }): Promise<void>;
  /** Shows the owner the quoted total (amount + HSP's gas fee, U-10). Throw to refuse. */
  onQuote?(p: Prepared): Promise<void>;
  onStatus?(s: PaymentStatus): Promise<void>;
  /** Called before submit_payment; journal the submit attempt so an uncertain submit is only ever queried. */
  onSubmit?(): Promise<void>;
}

export class AgenticClient {
  readonly caller: ToolCaller;
  readonly pollMs: number;
  constructor(caller: ToolCaller, opts: { pollMs?: number } = {}) {
    this.caller = caller;
    this.pollMs = opts.pollMs ?? 15_000;
  }
  async chainConfig(): Promise<Record<string, unknown>> {
    return this.caller.call("get_chain_config", {});
  }
  async createOrder(p: { orderId: string; payTo: Address; amount: bigint; token: TokenChoice; description: string; expiresAt: Date }): Promise<{ flowId: string; paymentRequestId: string }> {
    const value = formatUsd(p.amount, p.token.decimals);
    const cart = {
      contents: {
        // No merchant_name here: HSP sets it from the merchant_name argument (live schema, 2026-11-27).
        id: p.orderId, user_cart_confirmation_required: true, cart_expiry: p.expiresAt.toISOString(),
        payment_request: {
          method_data: [{ supported_methods: "https://www.x402.org/", data: { x402Version: 2, network: p.token.network, chain_id: p.token.chainId, contract_address: p.token.address, coin: p.token.coin } }],
          details: { id: p.orderId, display_items: [{ label: p.description, amount: { currency: "USD", value } }], total: { label: "Total", amount: { currency: "USD", value } } },
        },
      },
    };
    const r = await this.caller.call("create_order", { merchant_name: MERCHANT_NAME, pay_to: p.payTo, cart_mandate: cart });
    const flowId = pick(r, "flow_id") as string | undefined;
    const paymentRequestId = pick(r, "payment_request_id") as string | undefined;
    if (!flowId || !paymentRequestId) throw new Error("create_order returned no flow_id / payment_request_id");
    return { flowId, paymentRequestId };
  }
  /** Refuses unless get_order shows our pay_to. */
  async checkOrder(flowId: string, payTo: Address): Promise<void> {
    const o = await this.caller.call("get_order", { flow_id: flowId });
    if (!JSON.stringify(o).toLowerCase().includes(payTo.toLowerCase())) throw new Error("get_order does not show our pay_to; refusing");
  }
  /** prepare_payment, then refuses unless pay_to, payer, amount and the EIP-712 message all match what we ordered. */
  async prepare(flowId: string, payer: Address, expect: { payTo: Address; amount: bigint; token: TokenChoice }): Promise<Prepared> {
    const r = await this.caller.call("prepare_payment", { flow_id: flowId, payer, protocol: expect.token.protocol });
    const p = {
      eip712: pick(r, "eip712"), cart_hash: pick(r, "cart_hash"), token_total_raw: String(pick(r, "token_total_raw")),
      quote_expires_at: pick(r, "quote_expires_at"), pay_to: pick(r, "pay_to"), payer: pick(r, "payer"),
      payment_request_id: pick(r, "payment_request_id"), payment_payload: pick(r, "payment_payload"), payment_mandate_contents: pick(r, "payment_mandate_contents"),
    } as Prepared;
    verifyPrepared(p, payer, expect);
    return p;
  }
  async finalize(p: Prepared, signature: Hex): Promise<unknown> {
    if (Date.parse(p.quote_expires_at) <= Date.now()) throw new Error("quote expired");
    const r = await this.caller.call("finalize_payment", { signature, payment_payload: p.payment_payload, payment_mandate_contents: p.payment_mandate_contents, cart_hash: p.cart_hash });
    const m = pick(r, "payment_mandate_json");
    if (!m) throw new Error("finalize_payment returned no payment_mandate_json");
    return m;
  }
  async submit(mandate: unknown): Promise<string> {
    const r = await this.caller.call("submit_payment", { payment_mandate_json: typeof mandate === "string" ? mandate : JSON.stringify(mandate) });
    // Live HSP answers {data: {flow_id, metadata: {status, message}}}; the emulator used to answer {status}.
    const meta = (r.data as Record<string, unknown> | undefined)?.metadata as Record<string, unknown> | undefined;
    return String(meta?.status ?? pick(r, "status") ?? "payment-submitted");
  }
  async query(flowId: string): Promise<PaymentStatus> {
    const r = await this.caller.call("query_payment", { flow_id: flowId, expected_merchant_name: MERCHANT_NAME });
    return {
      status: String(pick(r, "status") ?? "unknown"), txHash: (pick(r, "tx_signature", "tx_hash") as Hex) ?? undefined,
      attributionVerified: pick(r, "attribution_verified") === true, reason: pick(r, "status_reason") as string | undefined,
    };
  }
  /** Polls until a final status or the timeout. A timeout returns the last status (the op stays pending, not failed). */
  async poll(flowId: string, opts: { timeoutMs: number; until?: (s: PaymentStatus) => boolean | Promise<boolean>; onStatus?: (s: PaymentStatus) => Promise<void> }): Promise<PaymentStatus & { timedOut: boolean }> {
    const deadline = Date.now() + opts.timeoutMs;
    let last: PaymentStatus = { status: "unknown" };
    for (;;) {
      try {
        last = await this.query(flowId);
        await opts.onStatus?.(last);
      } catch { /* transient: keep the last known status */ }
      if (FINAL_OK.includes(last.status) || FINAL_BAD.includes(last.status) || (await opts.until?.(last))) return { ...last, timedOut: false };
      if (Date.now() >= deadline) return { ...last, timedOut: true };
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  /** The full sequence from an existing order. Re-prepares once on quote expiry (error 30043). */
  async payOrder(flowId: string, payer: Account, expect: { payTo: Address; amount: bigint; token: TokenChoice }, hooks: PayHooks = {}): Promise<{ prepared: Prepared; status: string }> {
    await this.checkOrder(flowId, expect.payTo);
    for (let attempt = 0; ; attempt++) {
      const prepared = await this.prepare(flowId, payer.address, expect);
      await hooks.onQuote?.(prepared);
      if (!payer.signTypedData) throw new Error("payer cannot sign typed data");
      const typed = typedDataToSign(prepared.eip712);
      const signature = await payer.signTypedData(typed as Parameters<NonNullable<Account["signTypedData"]>>[0]);
      try {
        const mandate = await this.finalize(prepared, signature);
        await hooks.onSubmit?.();
        return { prepared, status: await this.submit(mandate) };
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (attempt === 0 && (code === "30043" || /expired/i.test((err as Error).message))) continue;
        throw err;
      }
    }
  }
}

/**
 * Live HSP sends `types.EIP712Domain` and a hex `domain.chainId` ("0x85"). viem derives the domain type itself and wants a
 * numeric chainId, so both are normalised here; the signed struct is unchanged.
 */
export function typedDataToSign(e: Prepared["eip712"]) {
  const types = { ...e.types };
  delete types.EIP712Domain;
  const domain = { ...e.domain, ...(e.domain.chainId != null ? { chainId: Number(e.domain.chainId) } : {}) };
  return { domain, types, primaryType: e.primaryType, message: e.message };
}

/** The signature payload must pay exactly our pay_to from our payer, for the order amount plus at most MAX_HSP_FEE. */
export function verifyPrepared(p: Prepared, payer: Address, expect: { payTo: Address; amount: bigint; token: TokenChoice }): void {
  if (!p.eip712 || !p.cart_hash || !p.token_total_raw) throw new Error("prepare_payment response is incomplete");
  if (!isAddressEqual(p.pay_to as Address, expect.payTo)) throw new Error("quote pays a different recipient; refusing to sign");
  if (!isAddressEqual(p.payer as Address, payer)) throw new Error("quote has a different payer; refusing to sign");
  const total = BigInt(p.token_total_raw);
  if (total < expect.amount || total > expect.amount + MAX_HSP_FEE) throw new Error(`quoted total ${total} outside [${expect.amount}, +MAX_HSP_FEE]; refusing to sign`);
  const m = p.eip712.message as Record<string, unknown>;
  const d = p.eip712.domain as Record<string, unknown>;
  if (p.eip712.primaryType !== "TransferWithAuthorization") throw new Error(`unexpected EIP-712 primaryType ${p.eip712.primaryType}`);
  if (!isAddressEqual(String(m.to) as Address, expect.payTo) || !isAddressEqual(String(m.from) as Address, payer)) throw new Error("EIP-712 message to/from differ from the order; refusing to sign");
  if (BigInt(String(m.value)) !== total) throw new Error("EIP-712 value differs from token_total_raw; refusing to sign");
  if (!isAddressEqual(String(d.verifyingContract) as Address, expect.token.address) || Number(d.chainId) !== expect.token.chainId) throw new Error("EIP-712 domain is not the chosen token; refusing to sign");
}

export function formatUsd(amount: bigint, decimals: number): string {
  const u = 10n ** BigInt(decimals);
  const cents = (amount * 100n) / u;
  if ((cents * u) / 100n !== amount) throw new Error("amount is not a whole number of cents");
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}
