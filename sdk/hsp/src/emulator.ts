// HSP emulator (P2.5): the 8 Agentic Payment tools over MCP, settling on a local chain with MockUSDC3009.
// Used by e2e:local and tests only. Tool names, arguments and response shapes follow the live HSP QA server
// (docs/evidence/hsp-tools-2026-11-27.json, hsp-payment-2026-11-27.json). Order state is process memory: this is
// a test fixture, not product state.
import { randomUUID, createHash } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createPublicClient, createWalletClient, hexToSignature, http, isAddressEqual, type Account, type Address, type Hex } from "viem";
import { serveMcpHttp } from "./mcp-http.ts";

export const EMULATOR_MANIFEST = {
  schemaSource: "live-2026-11-27" as const,
  tools: ["get_chain_config", "create_order", "get_order", "prepare_payment", "finalize_payment", "estimate_fee", "submit_payment", "query_payment"],
};
const tokenAbi = [
  {
    type: "function", name: "transferWithAuthorization", stateMutability: "nonpayable", outputs: [],
    inputs: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }, { name: "v", type: "uint8" }, { name: "r", type: "bytes32" }, { name: "s", type: "bytes32" }],
  },
] as const;

export interface EmulatorOptions {
  rpc: string;
  chainId: number;
  token: Address;
  tokenName?: string;
  gasAccount: Account; // submits transferWithAuthorization (HSP's relayer role)
  feeRaw?: bigint; // > 0 emulates a gateway that does not advance gas (U-10)
  safeConfirmations?: number;
  networkName?: string;
}
interface Order {
  flowId: string; paymentRequestId: string; merchant: string; payTo: Address; amountRaw: bigint; cart: unknown;
  payer?: Address; message?: Record<string, string>; cartHash?: string; txHash?: Hex; status: string;
}

export function createEmulator(o: EmulatorOptions) {
  const orders = new Map<string, Order>();
  const pub = createPublicClient({ transport: http(o.rpc) });
  const wallet = createWalletClient({ account: o.gasAccount, transport: http(o.rpc) });
  const network = o.networkName ?? "local";
  const fee = o.feeRaw ?? 0n;
  const ok = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }] });
  const fail = (code: string, message: string) => ({ isError: true, content: [{ type: "text" as const, text: JSON.stringify({ code, message }) }] });
  // Live HSP sends chainId as hex and includes EIP712Domain in types; the emulator does the same.
  const domain = { name: o.tokenName ?? "Mock USDC", version: "2", chainId: `0x${o.chainId.toString(16)}`, verifyingContract: o.token };

  async function status(ord: Order): Promise<string> {
    if (!ord.txHash) return ord.status;
    const r = await pub.getTransactionReceipt({ hash: ord.txHash }).catch(() => null);
    if (!r) return "payment-submitted";
    if (r.status !== "success") return "payment-failed";
    const depth = (await pub.getBlockNumber()) - r.blockNumber + 1n;
    return depth >= BigInt(o.safeConfirmations ?? 2) ? "payment-safe" : "payment-included";
  }

  function make(): McpServer {
    const s = new McpServer({ name: "hsp-agentic-payment-emulator", version: "0.0.0" });
    s.registerTool("get_chain_config", { description: "Networks and tokens", inputSchema: {} }, async () =>
      ok({ networks: [{ chain_id: o.chainId, name: network }], tokens: [{ chain_id: o.chainId, address: o.token, symbol: "USDC", payment_protocol: "eip3009", decimals: 6 }] }));
    s.registerTool("estimate_fee", { description: "Gateway fee", inputSchema: { flow_id: z.string().optional() } }, async () =>
      ok({ fee_raw: fee.toString(), gas_fee_advanced: fee === 0n }));
    s.registerTool("create_order", {
      description: "Create an order", inputSchema: { merchant_name: z.string(), pay_to: z.string(), cart_mandate: z.record(z.string(), z.unknown()) },
    }, async ({ merchant_name, pay_to, cart_mandate }) => {
      const c = (cart_mandate as { contents?: { id?: string; payment_request?: { details?: { id?: string; total?: { amount?: { value?: string; currency?: string } } } } } }).contents;
      const total = c?.payment_request?.details?.total?.amount;
      if (!c?.id || !total?.value || total.currency !== "USD") return fail("40000", "invalid cart_mandate");
      if ([...orders.values()].some((x) => x.paymentRequestId === c.id)) return fail("40001", "duplicate order id");
      const [i, f = ""] = total.value.split(".");
      const ord: Order = {
        flowId: randomUUID(), paymentRequestId: c.payment_request?.details?.id ?? c.id, merchant: merchant_name, payTo: pay_to as Address,
        amountRaw: BigInt(i) * 1_000_000n + BigInt(f.padEnd(6, "0")), cart: cart_mandate, status: "payment-required",
      };
      orders.set(ord.flowId, ord);
      return ok({ flow_id: ord.flowId, merchant_name: ord.merchant, payment_request_id: ord.paymentRequestId, payment_url: `emulator://pay/${ord.flowId}` });
    });
    s.registerTool("get_order", { description: "Read an order", inputSchema: { flow_id: z.string() } }, async ({ flow_id }) => {
      const ord = orders.get(flow_id);
      return ord ? ok({
        merchant_name: ord.merchant, payment_request_id: ord.paymentRequestId, status: await status(ord), cartmandate: ord.cart,
        method_data: [{ supported_methods: "https://www.x402.org/", data: { x402Version: 2, network, chain_id: o.chainId, contract_address: o.token, coin: "USDC", pay_to: ord.payTo } }],
      }) : fail("40400", "no such order");
    });
    s.registerTool("prepare_payment", { description: "Lock a 5-minute quote", inputSchema: { flow_id: z.string(), payer: z.string(), protocol: z.string() } }, async ({ flow_id, payer, protocol }) => {
      const ord = orders.get(flow_id);
      if (!ord) return fail("40400", "no such order");
      if (protocol !== "eip3009") return fail("40002", "emulator supports eip3009 only");
      if (ord.txHash) return fail("40003", "already submitted");
      const total = ord.amountRaw + fee;
      ord.payer = payer as Address;
      ord.message = {
        from: payer, to: ord.payTo, value: total.toString(), validAfter: "0", validBefore: String(Math.floor(Date.now() / 1000) + 600),
        nonce: `0x${createHash("sha256").update(`${flow_id}|${randomUUID()}`).digest("hex")}`,
      };
      const cartHash = `0x${createHash("sha256").update(JSON.stringify(ord.cart)).digest("hex")}`;
      ord.cartHash = cartHash;
      return ok({
        eip712: {
          domain, primaryType: "TransferWithAuthorization", message: ord.message,
          types: { EIP712Domain: [
            { name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }],
          TransferWithAuthorization: [
            { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
            { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
        },
        cart_hash: cartHash, token_total_raw: total.toString(), quote_expires_at: new Date(Date.now() + 300_000).toISOString(),
        pay_to: ord.payTo, payer, payment_request_id: ord.paymentRequestId, payment_payload: { flow_id, message: ord.message },
        payment_mandate_contents: { flow_id, cart_hash: cartHash }, gas_fee_advanced: fee === 0n,
      });
    });
    s.registerTool("finalize_payment", {
      description: "Attach the payer signature", inputSchema: { signature: z.string(), payment_payload: z.unknown(), payment_mandate_contents: z.unknown(), cart_hash: z.string() },
    }, async ({ signature, payment_payload }) => {
      const flow = (payment_payload as { flow_id?: string })?.flow_id;
      const ord = flow ? orders.get(flow) : undefined;
      if (!ord?.message) return fail("40400", "prepare first");
      const mandate = JSON.stringify({ flow_id: ord.flowId, message: ord.message, signature });
      return ok({ cart_hash: ord.cartHash ?? "", payment_hash: `0x${createHash("sha256").update(mandate).digest("hex")}`, payment_mandate_json: mandate });
    });
    s.registerTool("submit_payment", { description: "Submit on chain", inputSchema: { payment_mandate_json: z.string() } }, async ({ payment_mandate_json }) => {
      const m = JSON.parse(payment_mandate_json) as { flow_id: string; message: Record<string, string>; signature: Hex };
      const ord = orders.get(m.flow_id);
      if (!ord?.message || !ord.payer) return fail("40400", "no prepared order");
      const submitted = (st: string) => ok({ data: { flow_id: ord.flowId, metadata: { status: st, message: "payment processing, check status later or wait for webhook" } } });
      if (ord.txHash) return submitted(await status(ord));
      if (Number(m.message.validBefore) < Date.now() / 1000) return fail("30043", "quote expired");
      const sig = hexToSignature(m.signature);
      const v = Number(sig.v ?? BigInt(27 + (sig.yParity ?? 0)));
      const msg = ord.message;
      if (!isAddressEqual(msg.to as Address, ord.payTo)) return fail("40004", "pay_to mismatch");
      ord.txHash = await wallet.writeContract({
        chain: null, address: o.token, abi: tokenAbi, functionName: "transferWithAuthorization",
        args: [msg.from as Address, msg.to as Address, BigInt(msg.value), BigInt(msg.validAfter), BigInt(msg.validBefore), msg.nonce as Hex, v, sig.r, sig.s],
      });
      ord.status = "payment-submitted";
      return submitted(ord.status);
    });
    s.registerTool("query_payment", { description: "Payment status", inputSchema: { flow_id: z.string(), expected_merchant_name: z.string().optional() } }, async ({ flow_id, expected_merchant_name }) => {
      const ord = orders.get(flow_id);
      if (!ord) return fail("40400", "no such order");
      const st = await status(ord);
      return ok({
        flow_id, payment_request_id: ord.paymentRequestId, status: st, merchant_name: ord.merchant, expected_merchant_name: expected_merchant_name ?? null,
        attribution_verified: !expected_merchant_name || expected_merchant_name === ord.merchant,
        payment: { flow_id, payment_request_id: ord.paymentRequestId, status: st, tx_signature: ord.txHash ?? null, to_pay_address: ord.payTo,
          payer_address: ord.payer ?? null, chain: `eip155:${o.chainId}`, gas_fee_advanced: fee === 0n },
      });
    });
    return s;
  }
  return { make, orders, listen: (port?: number) => serveMcpHttp(make, { port }) };
}
