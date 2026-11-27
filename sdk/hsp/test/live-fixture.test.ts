// Replays the first live HSP QA payment (docs/evidence/hsp-payment-2026-11-27.json, HSK testnet 133) through
// AgenticClient, so the client is checked against HSP's real response shapes, not only the emulator's.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Account, Address, Hex } from "viem";
import { AgenticClient, MERCHANT_NAME, resolveToken, type ToolCaller } from "../src/index.ts";

const evidence = resolve(import.meta.dirname, "../../../docs/evidence");
const payment = JSON.parse(readFileSync(resolve(evidence, "hsp-payment-2026-11-27.json"), "utf8")) as {
  payTo: Address; payer: Address; trail: { step: string; body: Record<string, unknown> }[];
};
const tools = JSON.parse(readFileSync(resolve(evidence, "hsp-tools-2026-11-27.json"), "utf8")) as { chainConfig: Record<string, unknown> };
const recorded = (step: string) => structuredClone(payment.trail.find((t) => t.step === step)!.body);

function replay() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const caller: ToolCaller = {
    async call(name, args) {
      calls.push({ name, args });
      if (name === "get_chain_config") return structuredClone(tools.chainConfig);
      if (name === "query_payment") return payment.trail.filter((t) => t.step === "query_payment").at(-1)!.body;
      const body = recorded(name);
      if (name === "prepare_payment") body.quote_expires_at = new Date(Date.now() + 60_000).toISOString(); // recorded quote is past
      return body;
    },
    listTools: async () => [],
    close: async () => {},
  };
  return { caller, calls };
}

describe("AgenticClient against the recorded live HSP payment", () => {
  const { payTo, payer } = payment;
  const amount = 1_000_000n;

  it("uses the owner-confirmed merchant name", () => {
    expect(MERCHANT_NAME).toBe("supercuts-seoul");
  });

  it("finds the one eip3009 USDC on chain 133 in the live get_chain_config", () => {
    const t = resolveToken(tools.chainConfig, 133, "USDC");
    expect(t).toMatchObject({ address: "0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6", network: "hashkey-testnet", decimals: 6 });
  });

  it("create_order: sends the live cart shape and reads flow_id / payment_request_id", async () => {
    const { caller, calls } = replay();
    const hsp = new AgenticClient(caller);
    const token = resolveToken(await hsp.chainConfig(), 133, "USDC");
    const o = await hsp.createOrder({ orderId: "sc-test-1795766983613", payTo, amount, token, description: "test", expiresAt: new Date(Date.now() + 600_000) });
    expect(o).toEqual({ flowId: "a7268b14-2f96-4071-bcb3-6ecac9017951", paymentRequestId: "sc-test-1795766983613" });
    const args = calls.find((c) => c.name === "create_order")!.args as { merchant_name: string; cart_mandate: { contents: Record<string, unknown> } };
    expect(args.merchant_name).toBe("supercuts-seoul");
    expect(args.cart_mandate.contents.user_cart_confirmation_required).toBe(true);
    expect(args.cart_mandate.contents).not.toHaveProperty("merchant_name"); // the server sets it from merchant_name
  });

  it("payOrder: verifies the live quote, signs without EIP712Domain and a numeric chainId, reads the nested submit status", async () => {
    const { caller } = replay();
    const hsp = new AgenticClient(caller);
    const token = resolveToken(tools.chainConfig, 133, "USDC");
    let signed: { domain: Record<string, unknown>; types: Record<string, unknown> } | undefined;
    const signer = {
      address: payer, type: "local",
      signTypedData: async (p: { domain: Record<string, unknown>; types: Record<string, unknown> }) => { signed = p; return `0x${"11".repeat(65)}` as Hex; },
    } as unknown as Account;
    let quoted = "";
    const r = await hsp.payOrder("a7268b14-2f96-4071-bcb3-6ecac9017951", signer, { payTo, amount, token }, { onQuote: async (p) => { quoted = p.token_total_raw; } });
    expect(quoted).toBe("1000211");
    expect(signed!.types).not.toHaveProperty("EIP712Domain");
    expect(signed!.domain.chainId).toBe(133);
    expect(r.status).toBe("payment-submitted");
  });

  it("query_payment: reads status, tx hash and attribution from the live shape", async () => {
    const hsp = new AgenticClient(replay().caller);
    expect(await hsp.query("a7268b14-2f96-4071-bcb3-6ecac9017951")).toEqual({
      status: "payment-safe", txHash: "0xcc84f3cda6cdc6927b6d90fc6437d6489d9aeff0a236e384d30f0eade9b95975",
      attributionVerified: true, reason: "Block safe confirmed",
    });
  });
});
