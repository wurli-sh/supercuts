// Against anvil: deploy, fund vaults by EIP-3009 (third party submits), claim with real deposit proofs, sync the tree,
// check the root against currentRoot(), then roll the chain back (anvil_revert) and check the cache rolls back too.
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import type { Address } from "viem";
import { initCrypto } from "@supercuts-seoul/core";
import { createStore, newStateKey, type Store } from "@supercuts-seoul/store";
import { buildDepositInput, newNote } from "@supercuts-seoul/shielded";
import { createProver, installArtifacts } from "@supercuts-seoul/prover";
import {
  Contracts, erc20Abi, loadTree, network, publicClient, signAuthorization, splitSignature, supercutsShieldedPoolAbi, syncTree, waitFor, walletClient,
  type Deployment, type Public,
} from "../src/index.ts";
import { ANVIL_KEYS, deployLocal, startAnvil, type Anvil } from "../src/devnet.ts";

let anvil: Anvil, d: Deployment, pub: Public, c: Contracts, store: Store;
const relayer = privateKeyToAccount(ANVIL_KEYS[1]);
const admin = privateKeyToAccount(ANVIL_KEYS[0]);
let prover: ReturnType<typeof createProver>;
const owner: [bigint, bigint] = [1n, 2n];

beforeAll(async () => {
  await initCrypto();
  anvil = await startAnvil();
  d = await deployLocal(anvil.rpc, relayer.address);
  const net = network("local", anvil.rpc);
  pub = publicClient(net);
  c = new Contracts(pub, d);
  store = await createStore({ schema: "local", agentId: "t", stateKey: newStateKey() });
  const dir = resolve(import.meta.dirname, "../../../build/test-artifacts");
  const { serveDir } = await import("../../prover/test/fixture-server.ts");
  const s = await serveDir(resolve(import.meta.dirname, "../../../circuits/build/release"));
  await installArtifacts({ dir, baseUrl: s.url });
  s.server.close();
  prover = createProver({ dir });
}, 120_000);
afterAll(() => anvil?.stop());

async function fundAndClaim(amount: bigint) {
  const pool = { chainId: 31337, pool: d.pool, verifierVersion: 1, asset: d.asset };
  const note = newNote(pool, owner, amount);
  const input = buildDepositInput(note);
  const vault = await c.depositAddress(input.noteCommitment as bigint, amount);
  const payer = privateKeyToAccount(generatePrivateKey());
  const w = walletClient(network("local", anvil.rpc), admin);
  await waitFor(pub, await w.writeContract({ address: d.asset, abi: erc20Abi, functionName: "mint", args: [payer.address, amount] }), { blocks: 1 });
  const { authorization: a, signature } = await signAuthorization(pub, d.asset, payer, vault, amount);
  const { v, r, s } = splitSignature(signature);
  const rw = walletClient(network("local", anvil.rpc), relayer);
  await waitFor(pub, await rw.writeContract({ address: d.asset, abi: erc20Abi, functionName: "transferWithAuthorization", args: [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, v, r, s] }), { blocks: 1 });
  expect(await c.balanceOf(vault)).toBe(amount);
  const p = await prover.prove("deposit", input);
  const hash = await rw.writeContract({ address: d.pool, abi: supercutsShieldedPoolAbi, functionName: "claimDeposit", args: [p.a, p.b, p.c, p.input as unknown as readonly [bigint, bigint, bigint, bigint, bigint, bigint]] });
  return { note, receipt: await waitFor(pub, hash, { blocks: 1 }), vault: vault as Address };
}

describe("evm against anvil", () => {
  it("syncs NoteInserted into tree_leaves with matching roots, and rolls back on reorg", async () => {
    await fundAndClaim(5_000_000n);
    await fundAndClaim(10_000_000n);
    let r = await syncTree(store, c, { chunk: 3 });
    expect(r.leaves).toBe(2);
    const currentRoot = await pub.readContract({ address: d.pool, abi: supercutsShieldedPoolAbi, functionName: "currentRoot" });
    expect(r.root).toBe(currentRoot);
    expect((await loadTree(store, d.pool)).root).toBe(currentRoot);

    const snap = await pub.request({ method: "evm_snapshot" as never }) as string;
    await fundAndClaim(1_000_000n);
    r = await syncTree(store, c);
    expect(r.leaves).toBe(3);
    await pub.request({ method: "evm_revert" as never, params: [snap] as never });
    r = await syncTree(store, c);
    expect(r.rolledBack).toBe(1);
    expect(r.leaves).toBe(2);
    expect(r.root).toBe(currentRoot);
    expect(Number(await c.accountedBalance())).toBe(15_000_000);
  }, 120_000);

  it("waitFor detects reorged receipts and depth", async () => {
    const w = walletClient(network("local", anvil.rpc), admin);
    const snap = await pub.request({ method: "evm_snapshot" as never }) as string;
    const h = await w.writeContract({ address: d.asset, abi: erc20Abi, functionName: "mint", args: [admin.address, 1n] });
    await pub.waitForTransactionReceipt({ hash: h });
    await pub.request({ method: "anvil_mine" as never, params: ["0x2"] as never });
    expect((await waitFor(pub, h, { blocks: 3 })).status).toBe("success");
    await pub.request({ method: "evm_revert" as never, params: [snap] as never });
    await pub.request({ method: "anvil_mine" as never, params: ["0x3"] as never });
    await expect(waitFor(pub, h, { blocks: 1 }, { timeoutMs: 2_000 })).rejects.toThrow();
  }, 60_000);

  it("reads passports and check helpers", async () => {
    expect((await c.passportOf(admin.address)).owner).toBe("0x0000000000000000000000000000000000000000");
    expect(await c.registeredWallets()).toEqual([]);
    expect(network("hsk-mainnet").logChunk).toBe(1000);
    expect(() => network("nope")).toThrow();
  });
});
