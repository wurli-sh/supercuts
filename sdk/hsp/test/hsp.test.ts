import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { createWalletClient, http, type Address } from "viem";
import { ANVIL_KEYS, deployLocal, startAnvil, type Anvil } from "@supercuts-seoul/evm/devnet";
import { Contracts, erc20Abi, network, publicClient, type Deployment } from "@supercuts-seoul/evm";
import { AgenticClient, createEmulator, EMULATOR_MANIFEST, formatUsd, mcpCaller, resolveToken, type ToolCaller } from "../src/index.ts";

let anvil: Anvil, d: Deployment, url: string, close: () => Promise<void>, c: Contracts;
const admin = privateKeyToAccount(ANVIL_KEYS[0]);
beforeAll(async () => {
  anvil = await startAnvil();
  d = await deployLocal(anvil.rpc, privateKeyToAccount(ANVIL_KEYS[1]).address);
  c = new Contracts(publicClient(network("local", anvil.rpc)), d);
  const em = createEmulator({ rpc: anvil.rpc, chainId: 31337, token: d.asset, gasAccount: privateKeyToAccount(ANVIL_KEYS[2]), feeRaw: 3001n, safeConfirmations: 1 });
  ({ url, close } = await em.listen());
}, 120_000);
afterAll(async () => { await close?.(); anvil?.stop(); });

async function funded(amount: bigint) {
  const payer = privateKeyToAccount(generatePrivateKey());
  const w = createWalletClient({ account: admin, transport: http(anvil.rpc) });
  const h = await w.writeContract({ chain: null, address: d.asset, abi: erc20Abi, functionName: "mint", args: [payer.address, amount] });
  await c.pub.waitForTransactionReceipt({ hash: h });
  return payer;
}

describe("HSP emulator + AgenticClient", () => {
  it("exposes exactly the 8 guide tools", async () => {
    const caller = await mcpCaller(url);
    expect((await caller.listTools()).map((t) => t.name).sort()).toEqual([...EMULATOR_MANIFEST.tools].sort());
    await caller.close();
  });

  it("round trip: order -> prepare -> sign -> finalize -> submit -> payment-safe; payee gets amount + fee", async () => {
    const caller = await mcpCaller(url);
    const hsp = new AgenticClient(caller, { pollMs: 200 });
    const token = resolveToken(await hsp.chainConfig(), 31337);
    const payTo = privateKeyToAccount(generatePrivateKey()).address;
    const payer = await funded(5_010_000n);
    const order = await hsp.createOrder({ orderId: `t-${Date.now()}`, payTo, amount: 5_000_000n, token, description: "test", expiresAt: new Date(Date.now() + 600_000) });
    let quoted = "";
    const { status } = await hsp.payOrder(order.flowId, payer, { payTo, amount: 5_000_000n, token }, { onQuote: async (p) => { quoted = p.token_total_raw; } });
    expect(status).toBe("payment-submitted");
    expect(quoted).toBe("5003001");
    const final = await hsp.poll(order.flowId, { timeoutMs: 20_000 });
    expect(final.status).toBe("payment-safe");
    expect(final.attributionVerified).toBe(true);
    expect(await c.balanceOf(payTo)).toBe(5_003_001n);
    await caller.close();
  }, 60_000);

  it("refuses to sign when the quote's pay_to or amount differs from the order", async () => {
    const real = await mcpCaller(url);
    const tamper = (field: "pay_to" | "value"): ToolCaller => ({
      ...real,
      async call(name, args) {
        const r = await real.call(name, args);
        if (name !== "prepare_payment") return r;
        if (field === "pay_to") return { ...r, pay_to: "0x000000000000000000000000000000000000dEaD" };
        const e = r.eip712 as { message: Record<string, string> };
        return { ...r, eip712: { ...e, message: { ...e.message, value: "1" } } };
      },
    });
    const payTo = privateKeyToAccount(generatePrivateKey()).address;
    const payer = await funded(5_010_000n);
    for (const f of ["pay_to", "value"] as const) {
      const hsp = new AgenticClient(tamper(f));
      const token = resolveToken(await hsp.chainConfig(), 31337);
      const o = await hsp.createOrder({ orderId: `x-${f}-${Date.now()}`, payTo, amount: 5_000_000n, token, description: "t", expiresAt: new Date(Date.now() + 60_000) });
      await expect(hsp.payOrder(o.flowId, payer, { payTo, amount: 5_000_000n, token })).rejects.toThrow(/refusing/);
    }
    expect(await c.balanceOf(payTo)).toBe(0n);
    await real.close();
  }, 60_000);

  it("a polling timeout leaves the payment pending, not failed", async () => {
    const caller = await mcpCaller(url);
    const hsp = new AgenticClient(caller, { pollMs: 50 });
    const token = resolveToken(await hsp.chainConfig(), 31337);
    const o = await hsp.createOrder({ orderId: `p-${Date.now()}`, payTo: admin.address as Address, amount: 1_000_000n, token, description: "t", expiresAt: new Date(Date.now() + 60_000) });
    const r = await hsp.poll(o.flowId, { timeoutMs: 300 });
    expect(r.timedOut).toBe(true);
    expect(r.status).toBe("payment-required");
    await expect(hsp.checkOrder(o.flowId, "0x000000000000000000000000000000000000dEaD")).rejects.toThrow();
    await caller.close();
  });

  it("helpers", () => {
    expect(formatUsd(3_700_000n, 6)).toBe("3.70");
    expect(() => formatUsd(3_700_001n, 6)).toThrow();
    expect(() => resolveToken({ networks: [], tokens: [] }, 1)).toThrow();
  });
});
