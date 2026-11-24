// e2e runners (P2.8). `node scripts/e2e.ts local` runs the full scenario with Docker postgres:16, anvil, the HSP
// emulator, the relayer and sellers services, reference agents over MCP and the owner's CLI withdraw.
// Prints a JSON report, writes docs/evidence/e2e-<network>-<date>.json, exits non-zero on any failed check.
// Scripted runs act as a test owner: every would-be confirmation (approve_payment) is logged in the evidence.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { decodeEventLog, isAddressEqual, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { isFixedAmount, noteCommitment } from "@supercuts/core";
import { initHome, BuyerCoordinator, Ctx, HttpRelayer, wallet as noteWallet, RelayerError } from "@supercuts/coordinator";
import { buildDepositInput, newNote } from "@supercuts/shielded";
import { erc20Abi, signAuthorization, supercutsPassportAbi, supercutsShieldedPoolAbi, waitFor, walletClient, Contracts } from "@supercuts/evm";
import { openPg } from "@supercuts/store";
import { connect, runDeal, verifyPackage, type ToolClient } from "../agents/src/index.ts";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { BUYER_POLICY, startLocalnet, U, type Localnet } from "./lib/localnet.ts";
import { checkLeaks, selfTest, type TxRecord } from "./lib/leak-check.ts";

const root = resolve(import.meta.dirname, "..");
const network = process.argv[2] ?? "local";
const PG = process.env.E2E_DATABASE_URL ?? "postgres://postgres:supercuts-test@127.0.0.1:54329/supercuts";
const checks: { check: string; pass: boolean; detail?: unknown }[] = [];
const timings: Record<string, number> = {};
const evidence: Record<string, unknown> = { network, date: new Date().toISOString(), confirmationsLogged: [] as unknown[] };
const check = (name: string, pass: boolean, detail?: unknown) => { checks.push({ check: name, pass, detail: pass ? undefined : detail }); console.error(`${pass ? "PASS" : "FAIL"}  ${name}${pass ? "" : ` ${JSON.stringify(detail)?.slice(0, 300)}`}`); };
const time = async <T>(k: string, fn: () => Promise<T>) => { const t0 = Date.now(); try { return await fn(); } finally { timings[k] = Date.now() - t0; } };
const str = (v: unknown) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

if (network !== "local") {
  // The remote scenarios need the owner's H-steps (HSP allowlisting, funded wallets, deployed services). Report exactly
  // what is missing instead of guessing (plan §0 rule 1).
  const need: Record<string, string[]> = {
    "hsk-testnet": ["config/deployments/hsk-testnet.json (present)", "deployed relayer + sellers (P2.7, H-4) reachable: RELAYER_URL, SELLERS_URL", "buyer wallets funded with the mock token (mint by deployer)"],
    "hsp-testnet": ["U-1 resolved: hsp-testnet asset from get_chain_config", "HSP allowlist (H-1), WARP off", "payer funded (H-3)", "config/deployments/hsp-testnet.json"],
    "hsk-mainnet": ["config/deployments/hsk-mainnet.json (H-0 + G1)", "buyer wallets funded with USDC.e (H-3)", "e2e:hsk-testnet evidence"],
  };
  console.log(JSON.stringify({ ok: false, network, error: "not runnable from this machine yet", prerequisites: need[network] ?? ["unknown network"] }, null, 2));
  process.exit(1);
}

async function ensureInfra() {
  try { const db = await openPg(PG); await db.query("select 1"); await db.close(); } catch {
    execFileSync("docker", ["compose", "-f", resolve(root, "docker-compose.test.yml"), "up", "-d", "--wait", "postgres"], { stdio: "ignore" });
  }
}

let ln: Localnet | undefined;
const clients: ToolClient[] = [];
const homes = mkdtempSync(join(tmpdir(), "sc-e2e-homes-"));
try {
  await ensureInfra();
  // 1. deploy + services; the owner's home exists first so its wallet becomes the sellers' passport owner
  const ownerHome = join(homes, "owner");
  initHome(ownerHome, { role: "seller", network: "local", relayerUrl: "http://pending" });
  const ownerKey = (JSON.parse(readFileSync(join(ownerHome, "keys", "agent.json"), "utf8")) as { wallet: Hex }).wallet;
  ln = await time("boot", () => startLocalnet({ pgUrl: PG, ownerKey }));
  const deploymentFile = join(homes, "deployment.json");
  writeFileSync(deploymentFile, JSON.stringify(ln.d));
  const base = { network: "local", rpc: ln.anvil.rpc, relayerUrl: ln.relayerUrl, hspUrl: ln.hspUrl, deploymentFile, fundingRail: "hsp" as const, pollMs: 200 };
  initHome(ownerHome, { ...base, role: "seller" });
  evidence.deployment = ln.d;
  const relayer = new HttpRelayer(ln.relayerUrl);
  check("relayer health", (await relayer.health()).ok === true);
  const { artifactsStatus } = await import("@supercuts/prover");
  check("artifacts installed through the production installer from a local fixture server", Object.values(await artifactsStatus(ln.artifactsDir)).every((v) => v === "ok"));

  // 2. passports: buyers tier 1 (attester), sellers nova/pixel tier 1 and ghost tier 0 (localnet), 50 tags for nova
  const aw = walletClient(ln.net, ln.attester);
  const mkBuyer = async (handle: string, mint: bigint) => {
    const home = join(homes, handle);
    await cli.init(home, { ...base, role: "buyer", handle });
    const r = await cli.passportRegister(home, { handle, policy: BUYER_POLICY });
    const w = r.wallet as Address;
    await waitFor(ln!.pub, await aw.writeContract({ address: ln!.d.passport, abi: supercutsPassportAbi, functionName: "setTier", args: [w, 1] }), { blocks: 1 });
    await ln!.mint(w, mint);
    return { home, wallet: w };
  };
  const alice = await mkBuyer("alice", U("120"));
  const bob = await mkBuyer("bob", U("10"));
  const tags = await cli.sellerTagsGenerate(ownerHome, { handle: "nova", count: 50, seller: `${ln.sellersUrl}/s/nova` });
  await cli.sellerTagsGenerate(ownerHome, { handle: "pixel", count: 10, seller: `${ln.sellersUrl}/s/pixel` });
  check("owner generated 50 spend secrets locally and uploaded only tags", tags.generated === 50 && tags.uploaded === 50, tags);

  const env = { SUPERCUTS_ARTIFACTS_DIR: ln.artifactsDir, SUPERCUTS_MCP_APPROVALS: "owner-preauthorized" }; // scripted run = test owner
  const A = await connect("buyer", alice.home, env); clients.push(A);
  check("buyer MCP exposes exactly the buyer tools", (await A.tools()).sort().join() === ["accept_offer", "approve_payment", "counter_offer", "deal_status", "disclose_deal", "find_agents", "get_my_account", "get_passport", "open_negotiation", "prefund", "propose_offer", "settle_deal"].join());
  const found = await A.call<{ agents: { handle: string }[] }>("find_agents");
  check("find_agents lists the sellers", ["nova", "pixel", "ghost"].every((h) => found.agents.some((a) => a.handle === h)));

  // 3. pre-fund 50 through the HSP emulator
  const pre = await time("deposit", () => A.call<{ claimTx: Hex; fundingTx: Hex; rail: string; flowId: string; vault: Address }>("prefund", { amount: "50" }));
  check("prefund 50 via HSP: vault funded and claimed", pre.rail === "hsp" && Boolean(pre.claimTx), pre);
  evidence.prefund = pre;

  // 4. shielded deal: offer 40 -> counter 37 -> accept -> transferPrivate -> note delivery -> delivery
  const startBlock = await ln.pub.getBlockNumber();
  const deal1 = await time("pre-funded-deal", () => runDeal(A, { seller: "nova", serviceId: "market-brief", offer: "40", maxPrice: "40" }));
  check("shielded deal delivered (offer 40, counter 37)", deal1.state === "delivered" && deal1.steps.map((s) => s.tool).join() === "propose_offer,accept_offer,settle_deal", deal1);
  evidence.shieldedDeal = deal1;
  const acct = await A.call<{ shieldedBalance: string }>("get_my_account");
  check("buyer keeps 13 private change", acct.shieldedBalance === "13", acct);

  // seller owner withdraws locally: 10, 10, 10, 5 and 2 stays private
  const payout = privateKeyToAccount(generatePrivateKey()).address;
  const wd = await time("seller-withdraw", () => cli.sellerWithdraw(ownerHome, { handle: "nova", seller: `${ln!.sellersUrl}/s/nova`, to: payout, minPiece: "5" }));
  check("owner withdraw 10,10,10,5 with 2 private", (wd.rounds as { amount: string }[]).map((r) => r.amount).join() === "10,10,10,5" && wd.remainderPrivate === "2", wd);
  check("payout received 35", (await new Contracts(ln.pub, ln.d).balanceOf(payout)) === U("35"));
  evidence.withdraw = wd;
  const endBlock = await ln.pub.getBlockNumber();

  // 5. fallback funding: bob has no note -> 3.7 deal triggers inline funding of 5
  const B = await connect("buyer", bob.home, env); clients.push(B);
  const deal2 = await time("fallback-deal", () => runDeal(B, { seller: "pixel", serviceId: "logo-pack", offer: "3.7", maxPrice: "3.7" }));
  check("fallback deal delivered with inline funding of 5", deal2.state === "delivered" && deal2.settlement?.inlineFunding === true, deal2);

  // 6. public deal of 3
  const deal3 = await time("public-deal", () => runDeal(A, { seller: "pixel", serviceId: "icon", offer: "3", mode: "public", maxPrice: "3" }));
  check("public deal of 3 delivered via HSP", deal3.state === "delivered" && deal3.settlement?.kind === "hsp", deal3);

  // 7. refusal of ghost (tier 0)
  const deal4 = await runDeal(A, { seller: "ghost", serviceId: "anything", offer: "1", maxPrice: "1" });
  check("ghost refused by buyer policy", deal4.state === "rejected" && deal4.reason === "counterparty-tier", deal4);

  // 8. over-limit: needs owner approval, approve_payment completes it (test owner pre-authorization, logged)
  const deal5 = await runDeal(A, { seller: "nova", serviceId: "deep-dive", offer: "45", maxPrice: "45", approveIfAsked: true });
  (evidence.confirmationsLogged as unknown[]).push({ tool: "approve_payment", dealId: deal5.dealId, by: "test owner (scripted run)" });
  check("over-limit deal needed approval and completed", deal5.state === "delivered" && deal5.steps.some((s) => s.state === "needs-owner-approval") && deal5.steps.some((s) => s.tool === "approve_payment"), deal5);

  // 9. disclosure verify at a finalized block (anvil: finalized = latest - 64, emulated by mining)
  const auditorHome = join(homes, "auditor");
  const aud = await cli.init(auditorHome, { ...base, role: "auditor" });
  await ln.pub.request({ method: "anvil_mine" as never, params: ["0x46"] as never });
  const D = await connect("auditor", auditorHome, env); clients.push(D);
  check("auditor MCP exposes only verify_disclosure", (await D.tools()).join() === "verify_disclosure");
  for (const [label, id] of [["shielded", deal1.dealId], ["public", deal3.dealId]] as const) {
    const { package: pkg } = await A.call<{ package: unknown }>("disclose_deal", { dealId: id, auditorKey: aud.auditorKey });
    const v = await verifyPackage(D, pkg, true);
    check(`auditor verified the ${label} disclosure at a finalized block`, v.ok === true && v.checks.finalized === true, v);
    evidence[`disclosure-${label}`] = v;
  }

  // 10. crash and recovery, twice (after journal; after broadcast): each recovers to a single settlement
  for (const point of ["after-journal:transfer", "after-broadcast:transfer"]) {
    const c = await ln.buyer(`crash${point.length}${point[6]}`, BUYER_POLICY, { mint: U("60"), crashAt: (p) => { if (p === point) throw new Error(`crash at ${p}`); } });
    const { prefund } = await import("@supercuts/coordinator");
    await prefund(new Ctx({ ...c.ctx.d, crashAt: undefined }), U("50"));
    const id = (await c.coord.openNegotiation("nova")).dealId;
    await c.coord.proposeOffer(id, { serviceId: "market-brief", amount: U("40") });
    await c.coord.acceptOffer(id);
    let crashed = false;
    try { await c.coord.settleDeal(id); } catch { crashed = true; }
    const fresh = new BuyerCoordinator(new Ctx({ ...c.ctx.d, crashAt: undefined }));
    await fresh.recover();
    const st = await fresh.status(id);
    const consumed = await ln.pub.getContractEvents({ address: ln.d.pool, abi: supercutsShieldedPoolAbi, eventName: "DealTransferred", args: { dealCommitment: BigInt((await c.store.getDeal(id))!.commitment!) }, fromBlock: 0n });
    check(`crash ${point} recovers to exactly one settlement`, crashed && st.state === "delivered" && consumed.length === 1 && (await noteWallet(fresh.ctx).balance()) === U("13"), { crashed, st, settlements: consumed.length });
  }

  // 11. reorg rehearsal: fund a vault, revert past the funding transfer, then claim -> refused, nothing credited
  {
    const ctr = new Contracts(ln.pub, ln.d);
    const before = await ctr.accountedBalance();
    const payer = privateKeyToAccount(generatePrivateKey());
    const keys = { noteKey: new Uint8Array(32).fill(7) };
    const { babyJubPublicKey } = await import("@supercuts/core");
    const note = newNote({ chainId: 31337, pool: ln.d.pool, verifierVersion: 1, asset: ln.d.asset }, babyJubPublicKey(keys.noteKey), U("5"));
    const vault = await ctr.depositAddress(noteCommitment(note), U("5"));
    await ln.mint(payer.address, U("5"));
    const snap = await ln.pub.request({ method: "evm_snapshot" as never }) as string;
    const { authorization: a, signature } = await signAuthorization(ln.pub, ln.d.asset, payer, vault, U("5"));
    const { splitSignature } = await import("@supercuts/evm");
    const s = splitSignature(signature);
    await waitFor(ln.pub, await walletClient(ln.net, ln.admin).writeContract({ address: ln.d.asset, abi: erc20Abi, functionName: "transferWithAuthorization", args: [a.from, a.to, a.value, a.validAfter, a.validBefore, a.nonce, s.v, s.r, s.s] }), { blocks: 1 });
    const funded = await ctr.balanceOf(vault);
    await ln.pub.request({ method: "evm_revert" as never, params: [snap] as never });
    const proof = await ln.prover.prove("deposit", buildDepositInput(note));
    let refused = false;
    try { await relayer.claim(proof); } catch (e) { refused = e instanceof RelayerError && e.status === 409; }
    let reverted = false;
    try { await ln.pub.simulateContract({ account: ln.attester, address: ln.d.pool, abi: supercutsShieldedPoolAbi, functionName: "claimDeposit", args: [proof.a, proof.b, proof.c, proof.input as never] }); } catch (e) { reverted = /vault underfunded/.test(String((e as Error).message)); }
    check("reorg rehearsal: claim after reverting the funding transfer is refused and changes nothing", funded === U("5") && refused && reverted && (await ctr.accountedBalance()) === before, { funded, refused, reverted });
  }

  // 12. final assertions
  const ctr = new Contracts(ln.pub, ln.d);
  const [accounted, held] = await Promise.all([ctr.accountedBalance(), ctr.balanceOf(ln.d.pool)]);
  const claims = await ln.pub.getContractEvents({ address: ln.d.pool, abi: supercutsShieldedPoolAbi, eventName: "DepositClaimed", fromBlock: 0n });
  let dust = 0n;
  for (const c of claims) {
    const rc = await ln.pub.getTransactionReceipt({ hash: c.transactionHash });
    for (const l of rc.logs) {
      if (!isAddressEqual(l.address, ln.d.asset)) continue;
      const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
      if (ev.eventName === "Transfer" && isAddressEqual(ev.args.to, ln.d.pool)) dust += ev.args.value - c.args.amount!;
    }
  }
  check("pool token balance = accountedBalance + unaccounted HSP-fee dust", held === accounted + dust && dust >= 0n, { held, accounted, dust });
  check("every credited deposit is a fixed amount", claims.every((c) => isFixedAmount(c.args.amount!)));

  // note states and journal
  const { openAgent } = await import("@supercuts/coordinator");
  const aliceAgent = await openAgent(alice.home);
  const notes = await aliceAgent.store.listNotes(["pending-insert", "spendable", "reserved", "spent"]);
  check("note states: no reserved or pending-insert notes remain", notes.every((n) => n.status === "spendable" || n.status === "spent"), notes.map((n) => n.status));
  check("no open or duplicate operations in the buyer journal", (await aliceAgent.store.listOps()).length === 0);
  await aliceAgent.store.db.close();
  const transfers = await ln.pub.getContractEvents({ address: ln.d.pool, abi: supercutsShieldedPoolAbi, eventName: "DealTransferred", fromBlock: 0n });
  check("no duplicate settlements (each deal nullifier once)", new Set(transfers.map((t) => t.args.dealNullifier)).size === transfers.length);

  // privacy leak check on the shielded deal window (funding .. last withdraw)
  const sellerWallet = ln.sellerKeys.get("nova")!.wallet.address;
  const txs: TxRecord[] = [];
  for (let b = startBlock - 40n; b <= endBlock; b++) {
    const blk = await ln.pub.getBlock({ blockNumber: b < 0n ? 0n : b, includeTransactions: true });
    for (const tx of blk.transactions) {
      const rc = await ln.pub.getTransactionReceipt({ hash: tx.hash });
      const touches = isAddressEqual(tx.to ?? "0x0000000000000000000000000000000000000000", ln.d.pool) || isAddressEqual(tx.to ?? "0x0000000000000000000000000000000000000000", ln.d.passport) || rc.logs.some((l) => isAddressEqual(l.address, ln!.d.pool));
      const fundsVault = isAddressEqual(tx.to ?? "0x0000000000000000000000000000000000000000", ln.d.asset) && rc.logs.some((l) => l.topics[2] && l.topics[2].toLowerCase().endsWith(pre.vault.slice(2).toLowerCase()));
      if (!touches && !fundsVault) continue;
      const sel = tx.input.slice(0, 10);
      const role = fundsVault ? "funding" : sel === "0x" ? "claim" : rc.logs.some((l) => { try { return decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics }).eventName === "DealTransferred"; } catch { return false; } }) ? "transfer"
        : rc.logs.some((l) => { try { return decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics }).eventName === "NoteWithdrawn"; } catch { return false; } }) ? "withdraw" : "claim";
      if (isAddressEqual(tx.to ?? "0x0000000000000000000000000000000000000000", ln.d.passport)) continue; // passport admin txs carry no deal data; covered by the passport-never-holds-deals rule
      txs.push({ role, tx, receipt: rc });
    }
  }
  const leakBase = { sellerWallet, buyerWallet: alice.wallet, dealAmount: U("37"), changeAmount: U("13"), relayer: ln.attester.address, pool: ln.d.pool, asset: ln.d.asset };
  check("leak check self-test catches a planted seller address", selfTest(leakBase));
  const roles = txs.map((t) => t.role);
  const findings = checkLeaks({ ...leakBase, txs: txs.filter((t) => t.role !== "funding" || t.receipt.logs.some((l) => l.topics[2]?.toLowerCase().endsWith(pre.vault.slice(2).toLowerCase()))) });
  check("privacy leak check: no price, change or payee in the shielded deal's transactions", findings.length === 0 && roles.includes("funding") && roles.includes("transfer") && roles.filter((r) => r === "withdraw").length === 4, { findings, roles });
  evidence.leakCheck = { scope: roles, findings };

  // database separation (D-25)
  const admin = await openPg(PG);
  const cnt = async (q: string) => Number((await admin.query<{ n: number }>(q))[0].n);
  check("relayer schema holds no deals, transcripts or notes", (await cnt("select count(*)::int n from relayer.deals")) + (await cnt("select count(*)::int n from relayer.transcripts")) + (await cnt("select count(*)::int n from relayer.notes")) === 0);
  check("sellers schema holds no hsp_orders", (await cnt("select count(*)::int n from sellers.hsp_orders")) === 0);
  check("relayer stores nothing for identity-free relays", (await cnt("select count(*)::int n from relayer.operations where kind not in ('eip3009','public-settlement')")) === 0);
  const secretCols = await admin.query<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema in ('relayer','sellers') and table_name = 'spend_secrets'");
  check("no spend_secrets table on the hosted schemas", Number(secretCols[0].n) === 0);
  const relRole = await openPg(ln.relayerDb.databaseUrl!);
  const selRole = await openPg(ln.sellersDb.databaseUrl!);
  const denied = async (db: Awaited<ReturnType<typeof openPg>>, q: string) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test((e as Error).message); } };
  check("roles cannot read each other's schema", (await denied(relRole, "select * from sellers.deals")) && (await denied(selRole, "select * from relayer.operations")));
  await Promise.all([relRole.close(), selRole.close(), admin.close()]);

  // services never load a prover: bundle their entry points and inspect the module graph
  for (const svc of ["relayer", "sellers"]) {
    const r = await build({ entryPoints: [resolve(root, `services/${svc}/src/server.ts`)], bundle: true, platform: "node", format: "esm", write: false, metafile: true, logLevel: "silent", external: ["pg-native"] });
    const inputs = Object.keys(r.metafile.inputs);
    check(`${svc} module graph has no snarkjs or @supercuts/prover`, !inputs.some((i) => /snarkjs|sdk\/prover\//.test(i)), inputs.filter((i) => /snarkjs|sdk\/prover\//.test(i)));
  }

  evidence.timings = timings;
  evidence.budgetsEnforced = false; // D-28 budgets are enforced on HSK networks only
} catch (e) {
  check("scenario ran to completion", false, (e as Error).stack?.split("\n").slice(0, 6).join(" | "));
} finally {
  for (const c of clients) await c.close().catch(() => {});
  await ln?.stop().catch(() => {});
  rmSync(homes, { recursive: true, force: true });
}


const pass = checks.length > 0 && checks.every((c) => c.pass);
const out = resolve(root, `docs/evidence/e2e-${network}-${new Date().toISOString().slice(0, 10)}.json`);
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(str({ ...evidence, pass, checks, timings }), null, 2) + "\n");
console.log(JSON.stringify({ ok: pass, network, passed: checks.filter((c) => c.pass).length, failed: checks.filter((c) => !c.pass).map((c) => c.check), timings, evidence: out }, null, 2));
process.exit(pass ? 0 : 1);
