import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { initCrypto, noteCommitment, parseUnits, toJson } from "@supercuts-seoul/core";
import { createStore, newStateKey, type Store } from "@supercuts-seoul/store";
import { Contracts, erc20Abi, network, publicClient, signAuthorization, waitFor, walletClient, type Deployment, type Public } from "@supercuts-seoul/evm";
import { ANVIL_KEYS, deployLocal, startAnvil, type Anvil } from "@supercuts-seoul/evm/devnet";
import { buildDepositInput, newNote } from "@supercuts-seoul/shielded";
import { createProver, installArtifacts } from "@supercuts-seoul/prover";
import { notePublicKey, proofToJson, signRequest, authorizationToJson, type AgentKeys } from "@supercuts-seoul/coordinator";
import { newTransportKeys } from "@supercuts-seoul/transport";
import { createRelayerApp } from "../src/app.ts";
import { serveDir } from "../../../sdk/prover/test/fixture-server.ts";

let anvil: Anvil, d: Deployment, pub: Public, store: Store, app: ReturnType<typeof createRelayerApp>, c: Contracts;
let prover: ReturnType<typeof createProver>;
const attester = privateKeyToAccount(ANVIL_KEYS[1]);
const admin = privateKeyToAccount(ANVIL_KEYS[0]);
const U = (s: string) => parseUnits(s);
const post = async (path: string, body: unknown, ip = "1.1.1.1") => {
  const r = await app.fetch(new Request(`http://x${path}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: typeof body === "string" ? body : toJson(body) }));
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const keys = (): AgentKeys => ({ wallet: privateKeyToAccount(generatePrivateKey()), noteKey: new Uint8Array(32).fill(Math.floor(Math.random() * 200) + 1), transport: newTransportKeys() });
async function register(k: AgentKeys, handle: string) {
  const nk = notePublicKey(k);
  const req = await signRequest("register@31337", k.wallet, { owner: k.wallet.address, handle, wallet: k.wallet.address, transportKey: k.transport.publicKey, noteKeyX: nk[0].toString(), noteKeyY: nk[1].toString(), endpoint: "", policy: { perDealLimit: "100000000", dailyLimit: "100000000", minCounterpartyTier: 0, shieldedAbove: "10000000", allowPublic: true } });
  const r = await post("/passports", req, `reg-${handle}`);
  expect(r.status).toBe(200);
  await waitFor(pub, r.body.txHash as Hex, { blocks: 1 });
}
const mint = async (to: Address, v: bigint) => waitFor(pub, await walletClient(network("local", anvil.rpc), admin).writeContract({ address: d.asset, abi: erc20Abi, functionName: "mint", args: [to, v] }), { blocks: 1 });

beforeAll(async () => {
  await initCrypto();
  anvil = await startAnvil();
  d = await deployLocal(anvil.rpc, attester.address);
  const net = network("local", anvil.rpc);
  pub = publicClient(net);
  c = new Contracts(pub, d);
  store = await createStore({ schema: "relayer", agentId: "relayer", stateKey: newStateKey() });
  app = createRelayerApp({ store, net, deployment: d, pub, account: attester, rateLimit: { perMinute: 30 } });
  const s = await serveDir(resolve(import.meta.dirname, "../../../circuits/build/release"));
  const dir = (await installArtifacts({ dir: resolve(import.meta.dirname, "../../../build/test-artifacts"), baseUrl: s.url })).dir;
  s.server.close();
  prover = createProver({ dir });
}, 120_000);
afterAll(() => anvil?.stop());

describe("relayer", () => {
  it("health and the disabled HSP pass-through", async () => {
    const h = await app.fetch(new Request("http://x/health"));
    expect(h.status).toBe(200);
    expect(((await h.json()) as { hspPassthrough: boolean }).hspPassthrough).toBe(false);
    expect((await post("/hsp/create_order", {})).status).toBe(404);
    expect((await post("/relay/claim", "not json")).status).toBe(400);
    expect((await post("/relay/claim", { proof: { a: [] } })).body.error).toBe("invalid request");
  });

  it("claim: 409 underfunded before funding, success after; EIP-3009 checks; identity-free relays store nothing", async () => {
    const buyer = keys();
    await register(buyer, "buyer-one");
    const note = newNote({ chainId: 31337, pool: d.pool, verifierVersion: 1, asset: d.asset }, notePublicKey(buyer), U("5"));
    const proof = proofToJson(await prover.prove("deposit", buildDepositInput(note)));
    const before = await post("/relay/claim", { proof });
    expect(before.status).toBe(409);
    expect(before.body.error).toBe("underfunded");

    const vault = await c.depositAddress(noteCommitment(note), U("5"));
    await mint(buyer.wallet.address, U("20"));
    const target = { kind: "vault", commitment: noteCommitment(note).toString(), amount: U("5").toString() };
    const sign = async (to: Address, v: bigint, ttl = 3600) => { const s = await signAuthorization(pub, d.asset, buyer.wallet, to, v, ttl); return { authorization: authorizationToJson(s.authorization), signature: s.signature }; };
    // wrong `to`, non-fixed value, expired, no passport
    expect((await post("/relay/eip3009", { ...(await sign(admin.address, U("5"))), target })).body.error).toMatch(/wrong address/);
    expect((await post("/relay/eip3009", { ...(await sign(vault, U("4"))), target: { ...target, amount: U("4").toString() } })).body.error).toMatch(/fixed/);
    expect((await post("/relay/eip3009", { ...(await sign(vault, U("5"), -10)), target })).body.error).toMatch(/expired/);
    const stranger = keys();
    const sx = await signAuthorization(pub, d.asset, stranger.wallet, vault, U("5"));
    expect((await post("/relay/eip3009", { authorization: authorizationToJson(sx.authorization), signature: sx.signature, target })).status).toBe(403);
    const good = { ...(await sign(vault, U("5"))), target };
    const ok = await post("/relay/eip3009", good);
    expect(ok.status).toBe(200);
    await waitFor(pub, ok.body.txHash as Hex, { blocks: 1 });
    expect((await post("/relay/eip3009", good)).status).toBe(409); // replayed nonce

    const claimed = await post("/relay/claim", { proof });
    expect(claimed.status).toBe(200);
    await waitFor(pub, claimed.body.txHash as Hex, { blocks: 1 });
    expect(await c.accountedBalance()).toBe(U("5"));
    expect((await post("/relay/claim", { proof })).status).toBe(409); // duplicate: the vault was swept, nothing is sent

    const rows = await store.q("select kind from relayer.operations");
    expect(rows.every((r) => r.kind === "eip3009" || r.kind === "public-settlement")).toBe(true);
  }, 120_000);

  it("withdraw refuses non-fixed amounts; transfer refuses bad proofs", async () => {
    const fake = { a: ["1", "2"], b: [["1", "2"], ["3", "4"]], c: ["1", "2"], input: Array(9).fill("1") };
    fake.input[7] = U("3.7").toString();
    expect((await post("/relay/withdraw", { proof: fake })).body.error).toMatch(/fixed/);
    fake.input[7] = U("5").toString();
    expect((await post("/relay/withdraw", { proof: fake })).status).toBe(400);
    expect((await post("/relay/transfer", { proof: { ...fake, input: Array(11).fill("1") } })).status).toBe(400);
    expect((await post("/relay/transfer", { proof: fake })).body.error).toMatch(/11/);
  });

  it("passports must be signed by the registered wallet; signed requests are not replayable", async () => {
    const k = keys();
    const nk = notePublicKey(k);
    const other = privateKeyToAccount(generatePrivateKey());
    const payload = { owner: k.wallet.address, handle: "squat", wallet: k.wallet.address, transportKey: k.transport.publicKey, noteKeyX: nk[0].toString(), noteKeyY: nk[1].toString(), endpoint: "", policy: { perDealLimit: "1", dailyLimit: "1", minCounterpartyTier: 0, shieldedAbove: "1", allowPublic: true } };
    expect((await post("/passports", await signRequest("register@31337", other, payload))).status).toBe(403);
    const req = await signRequest("register@31337", k.wallet, payload);
    expect((await post("/passports", req)).status).toBe(200);
    expect((await post("/passports", req)).body.error).toMatch(/replayed/);
  });

  it("public settlements: verified on chain, refused when the payee is not the signer", async () => {
    const buyer = keys(), seller = keys(), mallory = keys();
    await register(buyer, "pub-buyer"); await register(seller, "pub-seller"); await register(mallory, "mallory");
    await mint(buyer.wallet.address, U("3"));
    const s = await signAuthorization(pub, d.asset, buyer.wallet, seller.wallet.address, U("3"));
    const pay = await post("/relay/eip3009", { authorization: authorizationToJson(s.authorization), signature: s.signature, target: { kind: "seller", handle: "pub-seller" } });
    expect(pay.status).toBe(200);
    await waitFor(pub, pay.body.txHash as Hex, { blocks: 1 });
    const payload = { kind: "eip3009" as const, txHash: pay.body.txHash as Hex, dealCommitment: "123", amount: U("3").toString(), buyer: buyer.wallet.address };
    expect((await post("/public-settlements", await signRequest("public-settlement@31337", mallory.wallet, payload))).status).toBe(400);
    expect((await post("/public-settlements", await signRequest("public-settlement@31337", seller.wallet, { ...payload, amount: U("4").toString() }))).status).toBe(400);
    expect((await post("/public-settlements", await signRequest("public-settlement@31337", seller.wallet, { ...payload, kind: "hsp" }))).body.error).toMatch(/paymentRequestId/);
    const rec = await post("/public-settlements", await signRequest("public-settlement@31337", seller.wallet, payload));
    expect(rec.status).toBe(200);
  }, 60_000);

  it("rate-limits per IP", async () => {
    const codes = [];
    for (let i = 0; i < 35; i++) codes.push((await post("/relay/transfer", {}, "9.9.9.9")).status);
    expect(codes).toContain(429);
    expect((await post("/relay/transfer", {}, "8.8.8.8")).status).toBe(400);
  });
});
