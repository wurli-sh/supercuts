// pnpm hsp:test-order quote|pay|status
// One real HSP QA test payment on HSK testnet 133 (USDC, eip3009), through the static-IP tunnel (D-38).
//   quote:  get_chain_config -> create_order -> get_order -> prepare_payment. Saves raw responses; signs nothing.
//   pay:    re-prepares the same flow, checks the quote against the confirmed total (HSP_CONFIRMED_TOTAL_RAW), signs the
//           EIP-712 payload with the payer wallet, finalize_payment -> submit_payment -> polls query_payment.
//   status: query_payment only.
// Every value HSP says the user must confirm (merchant name, pay_to, payer, token_total_raw) comes from env, never defaults:
//   HSP_MERCHANT_NAME, HSP_PAY_TO, HSP_PAYER, HSP_CONFIRMED_TOTAL_RAW (pay only), HSP_PROXY_SSH, HSP_ALLOWLISTED_IP.
// State: build/hsp-test-order.json (git-ignored). Never creates a second order while one is on file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { mcpCaller } from "@supercuts-seoul/hsp";
import { root } from "./lib/ops.ts";
import { egressIpv4, openTunnel, type Tunnel } from "./lib/hsp-tunnel.ts";

const mode = process.argv[2];
if (!["quote", "pay", "status"].includes(mode)) throw new Error("usage: hsp-test-order quote|pay|status");
const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`set ${k}`); return v; };
const merchant = need("HSP_MERCHANT_NAME");
const payTo = getAddress(need("HSP_PAY_TO"));
const payer = getAddress(need("HSP_PAYER"));
if (isAddressEqual(payTo, payer)) throw new Error("pay_to must differ from payer");
const CHAIN_ID = 133;
const AMOUNT_USD = "1.00";
const stateFile = resolve(root, "build/hsp-test-order.json");
const state: Record<string, unknown> = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
const save = () => { mkdirSync(resolve(root, "build"), { recursive: true }); writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n"); };
const log = (step: string, body: unknown) => { (state.trail as unknown[] ?? (state.trail = [])).push({ at: new Date().toISOString(), step, body }); save(); };

let tunnel: Tunnel | undefined;
process.on("exit", () => tunnel?.close());
tunnel = await openTunnel(need("HSP_PROXY_SSH"));
const ip = await egressIpv4(tunnel.proxyUrl);
if (ip !== need("HSP_ALLOWLISTED_IP")) throw new Error(`egress ${ip} is not the allowlisted IP`);
const hsp = await mcpCaller(process.env.HSP_MCP_URL ?? "https://mcp-qa.hashkeymerchant.com/", {}, tunnel.proxyUrl);

const prepare = async () => {
  const r = await hsp.call("prepare_payment", { flow_id: state.flowId, payer, protocol: "eip3009" });
  log("prepare_payment", r);
  return r;
};

try {
  if (mode === "quote") {
    if (state.flowId) throw new Error(`an order is already on file (${state.flowId}); use pay or status, or move ${stateFile} away`);
    const cfg = await hsp.call("get_chain_config", {});
    const net = (cfg.networks as { chain_id: number; name: string }[]).find((n) => Number(n.chain_id) === CHAIN_ID);
    const tokens = (cfg.tokens as Record<string, unknown>[]).filter((t) => Number(t.chain_id) === CHAIN_ID && t.payment_protocol === "eip3009" && t.symbol === "USDC");
    if (!net || tokens.length !== 1) throw new Error(`chain ${CHAIN_ID}: expected one eip3009 USDC, got ${tokens.length}`);
    const token = tokens[0];
    const id = `sc-test-${Date.now()}`;
    const value = { currency: "USD", value: AMOUNT_USD };
    const cart = {
      contents: {
        id, user_cart_confirmation_required: true, cart_expiry: new Date(Date.now() + 30 * 60_000).toISOString(),
        payment_request: {
          method_data: [{ supported_methods: "https://www.x402.org/", data: { x402Version: 2, network: net.name, chain_id: CHAIN_ID, contract_address: token.address, coin: token.symbol } }],
          details: { id, display_items: [{ label: "Supercuts HSP test", amount: value }], total: { label: "Total", amount: value } },
        },
      },
    };
    Object.assign(state, { merchant, payTo, payer, chainId: CHAIN_ID, token: token.address, amountUsd: AMOUNT_USD, orderId: id });
    log("create_order:request", { merchant_name: merchant, pay_to: payTo, cart_mandate: cart });
    const o = await hsp.call("create_order", { merchant_name: merchant, pay_to: payTo, cart_mandate: cart });
    log("create_order", o);
    const flat = JSON.stringify(o);
    state.flowId = (o.flow_id ?? (o.data as Record<string, unknown>)?.flow_id) ?? flat.match(/"flow_id":"([^"]+)"/)?.[1];
    state.paymentRequestId = (o.payment_request_id ?? (o.data as Record<string, unknown>)?.payment_request_id) ?? flat.match(/"payment_request_id":"([^"]+)"/)?.[1];
    save();
    if (!state.flowId) throw new Error("create_order returned no flow_id");
    const g = await hsp.call("get_order", { flow_id: state.flowId });
    log("get_order", g);
    if (!JSON.stringify(g).toLowerCase().includes(payTo.toLowerCase())) throw new Error("get_order does not show our pay_to");
    const p = await prepare();
    console.log(JSON.stringify({ ok: true, flowId: state.flowId, paymentRequestId: state.paymentRequestId, prepare: p }, null, 2));
  } else if (mode === "status") {
    const q = await hsp.call("query_payment", { flow_id: state.flowId, expected_merchant_name: merchant });
    log("query_payment", q);
    console.log(JSON.stringify(q, null, 2));
  } else {
    if (!state.flowId) throw new Error("no order on file; run quote first");
    if (state.submitted) throw new Error("already submitted once; use status (never resubmit)");
    const confirmedTotal = BigInt(need("HSP_CONFIRMED_TOTAL_RAW"));
    const p = await prepare();
    const e = p.eip712 as { domain: Record<string, unknown>; types: Record<string, unknown>; primaryType: string; message: Record<string, unknown> };
    const total = BigInt(String(p.token_total_raw));
    if (total !== confirmedTotal) throw new Error(`quote total ${total} != confirmed ${confirmedTotal}; ask the owner again`);
    if (!isAddressEqual(String(p.pay_to) as Address, payTo) || !isAddressEqual(String(p.payer) as Address, payer)) throw new Error("quote pay_to/payer differ");
    if (e.primaryType !== "TransferWithAuthorization") throw new Error(`unexpected primaryType ${e.primaryType}`);
    if (!isAddressEqual(String(e.message.to) as Address, payTo) || !isAddressEqual(String(e.message.from) as Address, payer)) throw new Error("EIP-712 to/from differ");
    if (BigInt(String(e.message.value)) !== total) throw new Error("EIP-712 value != token_total_raw");
    if (!isAddressEqual(String(e.domain.verifyingContract) as Address, state.token as Address) || Number(e.domain.chainId) !== CHAIN_ID) throw new Error("EIP-712 domain is not the chosen token");
    const wallet = JSON.parse(readFileSync(resolve(homedir(), ".supercuts/wallets/hsp-payer-testnet.json"), "utf8"));
    const account = privateKeyToAccount(wallet.private_key as Hex);
    if (!isAddressEqual(account.address, payer)) throw new Error("wallet file is not the confirmed payer");
    const types = { ...e.types } as Record<string, unknown>;
    delete types.EIP712Domain;
    const signature = await account.signTypedData({ domain: e.domain, types, primaryType: e.primaryType, message: e.message } as never);
    const f = await hsp.call("finalize_payment", { signature, payment_payload: p.payment_payload, payment_mandate_contents: p.payment_mandate_contents, cart_hash: p.cart_hash });
    log("finalize_payment", f);
    const mandate = f.payment_mandate_json ?? (f.data as Record<string, unknown>)?.payment_mandate_json;
    if (!mandate) throw new Error("finalize_payment returned no payment_mandate_json");
    state.submitted = new Date().toISOString(); save(); // journal before submit: an uncertain submit is only ever queried
    const s = await hsp.call("submit_payment", { payment_mandate_json: typeof mandate === "string" ? mandate : JSON.stringify(mandate) });
    log("submit_payment", s);
    let q: Record<string, unknown> = {};
    for (const end = Date.now() + 5 * 60_000; Date.now() < end;) {
      await new Promise((r) => setTimeout(r, 10_000));
      try { q = await hsp.call("query_payment", { flow_id: state.flowId, expected_merchant_name: merchant }); log("query_payment", q); } catch (err) { log("query_payment:error", String(err)); continue; }
      if (/payment-(safe|finalized|failed)/.test(JSON.stringify(q))) break;
    }
    console.log(JSON.stringify({ submit: s, last: q }, null, 2));
  }
} catch (err) {
  log("error", { message: (err as Error).message, code: (err as { code?: string }).code });
  console.error(JSON.stringify({ ok: false, error: (err as Error).message, code: (err as { code?: string }).code }));
  process.exitCode = 1;
} finally {
  await hsp.close().catch(() => {});
  tunnel?.close();
}
