// Remote e2e runners (P2.8): `pnpm e2e:testnet` (hsp-testnet = HSK testnet 133 with the organizer USDC, real HSP) and `pnpm e2e:mainnet`
// (USDC.e, eip3009 rail, small amounts). `node scripts/e2e.ts hsk-testnet` (mock token) still works but D-40 dropped it. Same scenario as e2e:local on the real chain, minus what only anvil can do
// (the reorg rehearsal). Real-token networks use small amounts (pre-fund 5 -> shielded deal 3.7 -> withdraw 1,1,1 with
// 0.7 private) and send withdraw payouts back to the funder.
//
//   node scripts/e2e.ts <network> [--rail hsp|eip3009] [--with-crash] [--no-finality-wait] [--scenario m1] [--prefund 5|10|50]
//   (--no-finality-wait keeps the auditor home and packages; `pnpm e2e:finality` records the finalized checks later)
//   (--scenario m1 is the small recycling mainnet scenario in scripts/e2e-m1.ts; it is the only one allowed on hsk-mainnet)
//   (--rail eip3009 on hsp-testnet rehearses the mainnet deposit path on the hosted deployment, without HSP)
//
// Runs against the hosted Render services (`pnpm provision:render --apply`): RELAYER_URL / SELLERS_URL default to the
// render.yaml names; SELLER_OWNER_HOME defaults to ~/.supercuts/hosted/testnet-owner (the hosted sellers' passport owner,
// for the withdraw). The D-25 checks connect to Supabase as each service role (~/.supercuts/hosted/testnet.json).
// hsp-testnet needs a successful `pnpm hsp:access` first (never retries a blocked HSP endpoint).
// Writes docs/evidence/e2e-<network>-<date>.json; exits non-zero on any failed check.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { decodeEventLog, isAddressEqual, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { FIXED_AMOUNTS, formatUnits, isFixedAmount } from "@supercuts-seoul/core";
import { initHome, BuyerCoordinator, Ctx, HttpRelayer, openAgent, prefund, wallet as noteWallet } from "@supercuts-seoul/coordinator";
import { createStore, openPg } from "@supercuts-seoul/store";
import { NoteWallet } from "@supercuts-seoul/shielded";
import { AgenticClient, mcpCaller } from "@supercuts-seoul/hsp";
import { Contracts, supercutsShieldedPoolAbi, erc20Abi, type Public } from "@supercuts-seoul/evm";
import { connect, runDeal, verifyPackage, type ToolClient } from "../agents/src/index.ts";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { BUYER_POLICY, newKeys, U } from "./lib/localnet.ts";
import { eventsSince, startRemotenet, type RemoteNetwork, type Remotenet } from "./lib/remotenet.ts";
import { loadSecrets, roleUrl } from "./lib/hosted-secrets.ts";
import { homedir } from "node:os";
import { checkLeaks, selfTest, type TxRecord } from "./lib/leak-check.ts";
import { egressIpv4, openTunnel, type Tunnel } from "./lib/hsp-tunnel.ts";
import { pendingDir, savePending } from "./lib/deferred-finality.ts";

const root = resolve(import.meta.dirname, "..");
const name = process.argv[2] as RemoteNetwork;
const argv = process.argv.slice(3);
const flag = (f: string) => argv.includes(f);
const opt = (f: string) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
if (!["hsk-testnet", "hsp-testnet", "hsk-mainnet"].includes(name)) throw new Error(`unknown remote network ${name}`);
if (opt("--scenario") === "m1") { await import("./e2e-m1.ts"); await new Promise(() => {}); } // e2e-m1 exits itself
if (opt("--scenario")) throw new Error("--scenario must be m1");
// D-41: the full scenario needs ~13 USDC and locks sub-1 notes; mainnet runs only the recycling M1 scenario.
if (name === "hsk-mainnet") throw new Error("hsk-mainnet runs only --scenario m1 (D-41)");
const rail = opt("--rail") as "hsp" | "eip3009" | undefined;
if (rail && rail !== "hsp" && rail !== "eip3009") throw new Error("--rail must be hsp or eip3009");
const realTokens = name !== "hsk-testnet";
const label = rail ? `${name}-${rail}` : name;
const withCrash = flag("--with-crash") || !realTokens;
// HSK testnet's finalized head lagged ~70 min on 2026-11-27 (safe ~5 min): 45 min was too short. Override with E2E_FINALITY_MIN.
const finalityWaitMin = flag("--no-finality-wait") ? 0 : Number(process.env.E2E_FINALITY_MIN ?? 120);
const budgetsEnforced = rail === "eip3009" || name !== "hsp-testnet" || process.env.E2E_ENFORCE_BUDGETS === "1"; // D-28: HSK networks; hsp-testnet is HSK too but HSP latency (U-9) is unknown

// scenario amounts (D-22 guard: deal and change amounts must not be fixed amounts, or the leak check proves nothing)
// Real tokens: --prefund 5 (default), 10 or 50 sizes the first deposit. 10 keeps the 3.7 pixel deal with 6.3 change; 50 buys
// nova's 37 market brief (13 change, withdraw 10,10,10,5 with 2 private). aliceFund covers the deposit, the public deal of 3
// and HSP's token fee.
const realPrefund = opt("--prefund") ?? "5";
if (!["5", "10", "50"].includes(realPrefund)) throw new Error("--prefund must be 5, 10 or 50");
if (opt("--prefund") && !realTokens) throw new Error("--prefund applies to real-token networks only");
const small = { aliceFund: "8.2", bobFund: "5.1", prefund: "5", deal1: { seller: "pixel", serviceId: "logo-pack", offer: "3.7", maxPrice: "3.7" }, dealAmount: "3.7", change: "1.3", minPiece: "1", pieces: "1,1,1", remainder: "0.7", payout: "3", crashFund: "5.1", crashPrefund: "5", crashDeal: { seller: "pixel" as const, serviceId: "logo-pack", amount: "3.7" } };
const realScenario = {
  "5": small,
  "10": { ...small, aliceFund: "13.2", prefund: "10", change: "6.3" },
  "50": { ...small, aliceFund: "53.2", prefund: "50", deal1: { seller: "nova", serviceId: "market-brief", offer: "37", maxPrice: "37" }, dealAmount: "37", change: "13", minPiece: "5", pieces: "10,10,10,5", remainder: "2", payout: "35" },
}[realPrefund]!;
const S = realTokens
  ? realScenario
  : { aliceFund: "120", bobFund: "10", prefund: "50", deal1: { seller: "nova", serviceId: "market-brief", offer: "40", maxPrice: "40" }, dealAmount: "37", change: "13", minPiece: "5", pieces: "10,10,10,5", remainder: "2", payout: "35", crashFund: "60", crashPrefund: "50", crashDeal: { seller: "nova" as const, serviceId: "market-brief", amount: "40" } };
for (const v of [S.dealAmount, S.change]) if (FIXED_AMOUNTS.includes(U(v))) throw new Error(`scenario amount ${v} is a fixed amount (D-22 guard)`);

const checks: { check: string; pass: boolean; detail?: unknown }[] = [];
const timings: Record<string, number> = {};
const evidence: Record<string, unknown> = { network: name, date: new Date().toISOString(), withCrash, scenario: S, confirmationsLogged: [] as unknown[], txs: {} as Record<string, unknown> };
const check = (c: string, pass: boolean, detail?: unknown) => { checks.push({ check: c, pass, detail: pass ? undefined : detail }); console.error(`${pass ? "PASS" : "FAIL"}  ${c}${pass ? "" : ` ${JSON.stringify(str(detail))?.slice(0, 300)}`}`); };
const time = async <T>(k: string, fn: () => Promise<T>) => { const t0 = Date.now(); try { return await fn(); } finally { timings[k] = Date.now() - t0; } };
const str = (v: unknown) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let hspTunnel: Tunnel | undefined;
/** Refuses to touch HSP unless `pnpm hsp:access` succeeded from the same egress IP. With HSP_PROXY_SSH (D-38) every
 *  HSP call in this process (and in agents it spawns) goes through the static-IP host via HSP_PROXY_URL. */
async function hspPreflight() {
  const f = resolve(root, "build/hsp-access-last.json");
  const last = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  if (last?.ok !== true) throw new Error("run `HSP_ALLOWLISTED_IP=<ip> pnpm hsp:access` successfully first; not calling HSP before access is confirmed");
  const via = process.env.HSP_PROXY_SSH;
  if (via) {
    hspTunnel = await openTunnel(via);
    process.env.HSP_PROXY_URL = hspTunnel.proxyUrl;
  } else {
    let warp = "";
    try { warp = execFileSync("warp-cli", ["status"], { encoding: "utf8", timeout: 10_000 }); } catch { /* not installed */ }
    if (/Status update:\s*Connected/i.test(warp)) throw new Error("Cloudflare WARP is connected; HSP would answer 403. Run `warp-cli disconnect`.");
  }
  const ip = await egressIpv4(hspTunnel?.proxyUrl);
  if (ip !== last.egressIpv4) throw new Error(`HSP egress IP is ${ip || "unknown"}, but hsp:access succeeded from ${last.egressIpv4}; not calling HSP`);
}

let rn: Remotenet | undefined;
const clients: ToolClient[] = [];
const homes = mkdtempSync(join(tmpdir(), `sc-e2e-${name}-homes-`));
let deferred: { id: string; auditorHome: string; packages: { label: string; dealId: string; pkg: unknown }[] } | undefined;
try {
  rn = await time("boot", () => startRemotenet({ network: name, rail }));
  if (rn.net.fundingRail === "hsp") await hspPreflight();
  const r = rn;
  evidence.rail = r.net.fundingRail;
  evidence.deployment = { pool: r.d.pool, passport: r.d.passport, asset: r.d.asset, relayer: r.d.relayer, chainId: r.net.chainId };
  evidence.endpoints = { relayer: r.relayerUrl, sellers: r.sellersUrl, hsp: r.hspUrl ?? null };
  const relayer = new HttpRelayer(r.relayerUrl);
  const rh = (await relayer.health()) as { ok?: boolean; network?: string; chainId?: number };
  check(`relayer health (serves ${name})`, rh.ok === true && rh.network === name && rh.chainId === r.net.chainId, rh);
  if (rh.network !== name) throw new Error(`the hosted relayer serves ${rh.network}, not ${name}`);

  // owner home: its wallet owns the hosted seller passports (created by provision:render)
  const ownerHome = process.env.SELLER_OWNER_HOME ?? join(homedir(), ".supercuts", "hosted", "testnet-owner");
  if (!existsSync(join(ownerHome, "keys", "agent.json"))) throw new Error(`no seller owner home at ${ownerHome}; run pnpm provision:render --apply`);
  const base = { network: name, relayerUrl: r.relayerUrl, hspUrl: r.hspUrl, fundingRail: r.net.fundingRail, pollMs: 1_500 };
  const sellerWallets: Record<string, Address> = {};
  const H = { nova: r.handle("nova"), pixel: r.handle("pixel"), ghost: r.handle("ghost") };
  const sellerUrl = (h: string) => `${r.sellersUrl}/s/${h}`;

  // buyers: CLI homes, passports through the relayer, tier 1 by the attester, tokens from the funder
  const mkBuyer = async (label: string, amount: string, policy = BUYER_POLICY) => {
    const home = join(homes, label);
    const handle = `${label}-${r.runId}`;
    await cli.init(home, { ...base, role: "buyer", handle });
    const reg = await cli.passportRegister(home, { handle, policy });
    const w = reg.wallet as Address;
    await r.setTier(w, 1);
    const fundTx = await r.fund(w, U(amount));
    (evidence.txs as Record<string, unknown>)[`fund-${label}`] = { tx: fundTx, amount };
    return { home, wallet: w, handle };
  };
  const alice = await mkBuyer("alice", S.aliceFund);
  const bob = await mkBuyer("bob", S.bobFund, realTokens ? { ...BUYER_POLICY, perDealLimit: U("3") } : BUYER_POLICY);
  const tags = await cli.sellerTagsGenerate(ownerHome, { handle: H[S.deal1.seller as "nova"], count: 20, seller: sellerUrl(H[S.deal1.seller as "nova"]) });
  if (S.deal1.seller !== "pixel") await cli.sellerTagsGenerate(ownerHome, { handle: H.pixel, count: 10, seller: sellerUrl(H.pixel) });
  check("owner generated spend secrets locally and uploaded only tags", tags.uploaded === 20, tags);

  const env = { SUPERCUTS_ARTIFACTS_DIR: r.artifactsDir, SUPERCUTS_MCP_APPROVALS: "owner-preauthorized" }; // scripted run = test owner
  const A = await connect("buyer", alice.home, env); clients.push(A);
  const found = await A.call<{ agents: { handle: string; wallet: Address }[] }>("find_agents");
  check("find_agents lists the hosted sellers", [H.nova, H.pixel, H.ghost].every((h) => found.agents.some((a) => a.handle === h)), found.agents.map((a) => a.handle));
  for (const k of ["nova", "pixel", "ghost"] as const) sellerWallets[k] = (await A.call<{ wallet: Address }>("get_passport", { who: H[k] })).wallet;

  // 0. The hosted seller persists across runs: a previous run's later deals (e.g. the fallback deal) leave received notes on
  //    the seller service. Sweep them to the funder first, so step 2's withdraw sees only this run's deal note.
  if (realTokens) {
    const h = H[S.deal1.seller as "pixel"];
    const sweep = await cli.sellerWithdraw(ownerHome, { handle: h, seller: sellerUrl(h), to: r.funder.address, minPiece: S.minPiece });
    evidence.preRunSweep = sweep;
    console.error(`INFO  swept ${(sweep.rounds as unknown[]).length} leftover withdraw round(s) from earlier runs`);
  }

  // 1. pre-fund (HSP on hsp-testnet, EIP-3009 through the relayer elsewhere)
  const fundStart = await r.pub.getBlockNumber();
  const pre = await time("deposit", () => A.call<{ claimTx: Hex; fundingTx: Hex; rail: string; flowId?: string; vault: Address }>("prefund", { amount: S.prefund }));
  check(`prefund ${S.prefund} via ${r.net.fundingRail}: vault funded and claimed`, pre.rail === r.net.fundingRail && Boolean(pre.claimTx), pre);
  evidence.prefund = pre;

  // 2. shielded deal, then the owner's local withdraw (payout back to the funder on real tokens)
  const deal1 = await time("pre-funded-deal", () => runDeal(A, { ...S.deal1, seller: H[S.deal1.seller as "nova"] }));
  check(`shielded deal delivered (${S.deal1.offer}${S.deal1.offer !== S.dealAmount ? ` -> ${S.dealAmount}` : ""})`, deal1.state === "delivered", deal1);
  evidence.shieldedDeal = deal1;
  const acct = await A.call<{ shieldedBalance: string }>("get_my_account");
  check(`buyer keeps ${S.change} private change`, acct.shieldedBalance === S.change, acct);
  const payout = realTokens ? r.funder.address : privateKeyToAccount(generatePrivateKey()).address;
  const ctr = new Contracts(r.pub, r.d);
  const payoutBefore = await ctr.balanceOf(payout);
  // Sub-minPiece remainders of earlier runs stay private in the owner home (step 0 cannot withdraw them). Count only ours.
  const privateBefore = await (async () => {
    const o = await openAgent(ownerHome);
    try {
      const pass = await o.ctx.passport(sellerWallets[S.deal1.seller as "pixel"]);
      const w = new NoteWallet(o.store, { chainId: BigInt(r.net.chainId), pool: r.d.pool, verifierVersion: BigInt(r.d.verifierVersion), asset: r.d.asset }, pass!.noteKey);
      return await w.balance();
    } finally { await o.store.db.close(); }
  })();
  evidence.ownerPrivateBefore = formatUnits(privateBefore);
  const wd = await time("seller-withdraw", () => cli.sellerWithdraw(ownerHome, { handle: H[S.deal1.seller as "nova"], seller: sellerUrl(H[S.deal1.seller as "nova"]), to: payout, minPiece: S.minPiece }));
  check(`owner withdraw ${S.pieces} with ${S.remainder} private`, (wd.rounds as { amount: string }[]).map((x) => x.amount).join() === S.pieces && U(wd.remainderPrivate as string) - privateBefore === U(S.remainder), { ...wd, privateBefore: formatUnits(privateBefore) });
  check(`payout received ${S.payout}`, (await ctr.balanceOf(payout)) - payoutBefore === U(S.payout));
  evidence.withdraw = wd;
  const endBlock = await r.pub.getBlockNumber();

  // 3. fallback (inline funding) and over-limit approval. Real tokens: one deal by bob (limit 3) covers both.
  const B = await connect("buyer", bob.home, env); clients.push(B);
  if (realTokens) {
    const deal2 = await time("fallback-deal", () => runDeal(B, { seller: H.pixel, serviceId: "logo-pack", offer: "3.7", maxPrice: "3.7", approveIfAsked: true }));
    (evidence.confirmationsLogged as unknown[]).push({ tool: "approve_payment", dealId: deal2.dealId, by: "test owner (scripted run)" });
    check("over-limit deal needed approval, then settled with inline funding of 5", deal2.state === "delivered" && deal2.steps.some((s) => s.state === "needs-owner-approval") && deal2.settlement?.inlineFunding === true, deal2);
    evidence.fallbackDeal = deal2;
  } else {
    const deal2 = await time("fallback-deal", () => runDeal(B, { seller: H.pixel, serviceId: "logo-pack", offer: "3.7", maxPrice: "3.7" }));
    check("fallback deal delivered with inline funding of 5", deal2.state === "delivered" && deal2.settlement?.inlineFunding === true, deal2);
    const deal5 = await runDeal(A, { seller: H.nova, serviceId: "deep-dive", offer: "45", maxPrice: "45", approveIfAsked: true });
    (evidence.confirmationsLogged as unknown[]).push({ tool: "approve_payment", dealId: deal5.dealId, by: "test owner (scripted run)" });
    check("over-limit deal needed approval and completed", deal5.state === "delivered" && deal5.steps.some((s) => s.state === "needs-owner-approval"), deal5);
  }

  // 4. public deal of 3 and the refusal of ghost (tier 0)
  const deal3 = await time("public-deal", () => runDeal(A, { seller: H.pixel, serviceId: "icon", offer: "3", mode: "public", maxPrice: "3" }));
  check(`public deal of 3 delivered (${r.net.fundingRail})`, deal3.state === "delivered" && deal3.settlement?.kind === r.net.fundingRail, deal3);
  evidence.publicDeal = deal3;
  const deal4 = await runDeal(A, { seller: H.ghost, serviceId: "anything", offer: "1", maxPrice: "1" });
  check("ghost refused by buyer policy", deal4.state === "rejected" && deal4.reason === "counterparty-tier", deal4);

  // 5. crash and recovery (real tokens: only with --with-crash, it costs a deposit each)
  if (withCrash) {
    for (const point of ["after-journal:transfer", "after-broadcast:transfer"]) {
      const keys = newKeys();
      const label = `crash${point[6]}-${r.runId}`;
      const store = await createStore({ pgliteDir: join(homes, label), schema: "local", agentId: label, stateKey: "11".repeat(32) });
      await r.register(keys, label, keys.wallet.address, BUYER_POLICY, "", 1);
      await r.fund(keys.wallet.address, U(S.crashFund));
      const d = { store, net: r.net, deployment: r.d, pub: r.pub, keys, relayer, prover: r.prover, fundingRail: r.net.fundingRail, pollMs: 1_500,
        hsp: r.hspUrl ? async () => new AgenticClient(await mcpCaller(r.hspUrl!), { pollMs: 3_000 }) : undefined };
      await prefund(new Ctx(d), U(S.crashPrefund));
      const coord = new BuyerCoordinator(new Ctx({ ...d, crashAt: (p: string) => { if (p === point) throw new Error(`crash at ${p}`); } }));
      const id = (await coord.openNegotiation(H[S.crashDeal.seller])).dealId;
      const st = await coord.proposeOffer(id, { serviceId: S.crashDeal.serviceId, amount: U(S.crashDeal.amount) });
      if ((st as { state?: string }).state === "negotiating") await coord.acceptOffer(id);
      let crashed = false;
      try { await coord.settleDeal(id); } catch { crashed = true; }
      const fresh = new BuyerCoordinator(new Ctx(d));
      await fresh.recover();
      const status = await fresh.status(id);
      const consumed = await eventsSince(r.pub, r, "DealTransferred", { dealCommitment: BigInt((await store.getDeal(id))!.commitment!) });
      check(`crash ${point} recovers to exactly one settlement`, crashed && status.state === "delivered" && consumed.length === 1 && (await noteWallet(fresh.ctx).balance()) === U(S.change), { crashed, status, settlements: consumed.length });
      await store.db.close();
    }
  }

  // 6. disclosures: verified now at the latest block, then again once the deal's block is finalized
  // without the finality wait the auditor home outlives the run, so `pnpm e2e:finality` can verify the packages later
  const deferId = `${label}-${new Date().toISOString().slice(0, 10)}-${r.runId}`;
  const auditorHome = finalityWaitMin > 0 ? join(homes, "auditor") : join(pendingDir(deferId), "auditor");
  const aud = await cli.init(auditorHome, { ...base, role: "auditor" });
  const D = await connect("auditor", auditorHome, env); clients.push(D);
  check("auditor MCP exposes only verify_disclosure", (await D.tools()).join() === "verify_disclosure");
  const pkgs: [string, unknown][] = [];
  for (const [label, id] of [["shielded", deal1.dealId], ["public", deal3.dealId]] as const) {
    const { package: pkg } = await A.call<{ package: unknown }>("disclose_deal", { dealId: id, auditorKey: aud.auditorKey });
    const v = await verifyPackage(D, pkg, false);
    check(`auditor verified the ${label} disclosure (latest block)`, v.ok === true, v);
    pkgs.push([label, pkg]);
  }
  if (finalityWaitMin > 0) {
    const until = Date.now() + finalityWaitMin * 60_000;
    for (const [label, pkg] of pkgs) {
      let v = await verifyPackage(D, pkg, true);
      while (!(v.ok && v.checks.finalized) && Date.now() < until) { await sleep(60_000); v = await verifyPackage(D, pkg, true); }
      check(`auditor verified the ${label} disclosure at a finalized block`, v.ok === true && v.checks.finalized === true, v);
      evidence[`disclosure-${label}`] = v;
    }
  } else {
    deferred = { id: deferId, auditorHome, packages: pkgs.map(([l, pkg], i) => ({ label: l, dealId: [deal1.dealId, deal3.dealId][i], pkg })) };
    evidence.finality = { status: "pending", deferred: deferId, recheck: "pnpm e2e:finality" };
  }

  // 7. final assertions
  const [accounted, held] = await Promise.all([ctr.accountedBalance(), ctr.balanceOf(r.d.pool)]);
  const claims = await eventsSince(r.pub, r, "DepositClaimed");
  let dust = 0n;
  for (const c of claims) {
    const rc = await r.pub.getTransactionReceipt({ hash: c.transactionHash });
    for (const l of rc.logs) {
      if (!isAddressEqual(l.address, r.d.asset)) continue;
      const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
      if (ev.eventName === "Transfer" && isAddressEqual(ev.args.to, r.d.pool)) dust += ev.args.value - (c.args as { amount: bigint }).amount;
    }
  }
  check("pool token balance = accountedBalance + unaccounted HSP-fee dust", held === accounted + dust && dust >= 0n, { held, accounted, dust });
  check("every credited deposit is a fixed amount", claims.every((c) => isFixedAmount((c.args as { amount: bigint }).amount)));
  const aliceAgent = await openAgent(alice.home);
  const notes = await aliceAgent.store.listNotes(["pending-insert", "spendable", "reserved", "spent"]);
  check("note states: no reserved or pending-insert notes remain", notes.every((n) => n.status === "spendable" || n.status === "spent"), notes.map((n) => n.status));
  check("no open or duplicate operations in the buyer journal", (await aliceAgent.store.listOps()).length === 0);
  await aliceAgent.store.db.close();

  // privacy leak check over the shielded deal window (funding .. last withdraw)
  const txs: TxRecord[] = [];
  const relevant = [r.d.pool, r.d.passport, r.d.asset].map((x) => x.toLowerCase());
  for (let b = fundStart; b <= endBlock; b++) {
    const blk = await r.pub.getBlock({ blockNumber: b, includeTransactions: true });
    for (const tx of blk.transactions) {
      if (!tx.to || !relevant.includes(tx.to.toLowerCase())) continue;
      const rc = await r.pub.getTransactionReceipt({ hash: tx.hash });
      const fundsVault = isAddressEqual(tx.to, r.d.asset) && rc.logs.some((l) => l.topics[2]?.toLowerCase().endsWith(pre.vault.slice(2).toLowerCase()));
      const touches = isAddressEqual(tx.to, r.d.pool) || rc.logs.some((l) => isAddressEqual(l.address, r.d.pool));
      if (isAddressEqual(tx.to, r.d.passport) || (!touches && !fundsVault)) continue;
      const evName = (n: string) => rc.logs.some((l) => { try { return decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics }).eventName === n; } catch { return false; } });
      txs.push({ role: fundsVault ? "funding" : evName("DealTransferred") ? "transfer" : evName("NoteWithdrawn") ? "withdraw" : "claim", tx, receipt: rc });
    }
  }
  const leakBase = { sellerWallet: sellerWallets[S.deal1.seller], buyerWallet: alice.wallet, dealAmount: U(S.dealAmount), changeAmount: U(S.change), relayer: r.relayerAddress, pool: r.d.pool, asset: r.d.asset };
  check("leak check self-test catches a planted seller address", selfTest(leakBase));
  const roles = txs.map((t) => t.role);
  const findings = checkLeaks({ ...leakBase, txs });
  check("privacy leak check: no price, change or payee in the shielded deal's transactions", findings.length === 0 && roles.includes("funding") && roles.includes("transfer") && roles.filter((x) => x === "withdraw").length === S.pieces.split(",").length, { findings, roles });
  evidence.leakCheck = { scope: roles, findings, txs: txs.map((t) => ({ role: t.role, tx: t.tx.hash })) };

  // database separation (D-25) on the hosted Supabase database, as each service role
  const sec = loadSecrets("testnet");
  if (sec.supabase) {
    const relRole = await openPg(roleUrl(sec.supabase, "supercuts_relayer"));
    const selRole = await openPg(roleUrl(sec.supabase, "supercuts_sellers"));
    const cnt = async (db: Awaited<ReturnType<typeof openPg>>, q: string) => Number((await db.query<{ n: number }>(q))[0].n);
    check("relayer schema holds no deals, transcripts or notes", (await cnt(relRole, "select count(*)::int n from relayer.deals")) + (await cnt(relRole, "select count(*)::int n from relayer.transcripts")) + (await cnt(relRole, "select count(*)::int n from relayer.notes")) === 0);
    check("sellers schema holds no hsp_orders", (await cnt(selRole, "select count(*)::int n from sellers.hsp_orders")) === 0);
    const denied = async (db: Awaited<ReturnType<typeof openPg>>, q: string) => { try { await db.query(q); return false; } catch (e) { return /permission denied/.test((e as Error).message); } };
    check("roles cannot read each other's schema", (await denied(relRole, "select * from sellers.deals")) && (await denied(selRole, "select * from relayer.operations")));
    await Promise.all([relRole.close(), selRole.close()]);
  } else evidence.databaseSeparation = "not checked (no hosted secrets for this environment)";

  for (const svc of ["relayer", "sellers"]) {
    const b = await build({ entryPoints: [resolve(root, `services/${svc}/src/server.ts`)], bundle: true, platform: "node", format: "esm", write: false, metafile: true, logLevel: "silent", external: ["pg-native"] });
    const bad = Object.keys(b.metafile.inputs).filter((i) => /snarkjs|sdk\/prover\//.test(i));
    check(`${svc} module graph has no snarkjs or @supercuts-seoul/prover`, bad.length === 0, bad);
  }

  // D-28 budgets on HSK networks: pre-funded deal and full withdraw <= 60 s; deposit reported until U-9 is known
  evidence.budgetsEnforced = budgetsEnforced;
  if (budgetsEnforced) {
    check("budget: pre-funded deal <= 60 s", timings["pre-funded-deal"] <= 60_000, timings["pre-funded-deal"]);
    check("budget: full seller withdraw <= 60 s", timings["seller-withdraw"] <= 60_000, timings["seller-withdraw"]);
  }
  evidence.payout = { to: payout, amount: S.payout };
  evidence.explorer = r.net.explorer;
  evidence.leftoverOnBuyers = { alice: formatUnits(await ctr.balanceOf(alice.wallet)), bob: formatUnits(await ctr.balanceOf(bob.wallet)) };
} catch (e) {
  check("scenario ran to completion", false, (e as Error).stack?.split("\n").slice(0, 6).join(" | "));
} finally {
  hspTunnel?.close();
  for (const c of clients) await c.close().catch(() => {});
  await rn?.stop().catch(() => {});
  // Keep the homes when a run fails: they hold the buyers' keys and any pending deposit's secrets (`supercuts recover`).
  if (checks.length > 0 && checks.every((c) => c.pass)) rmSync(homes, { recursive: true, force: true });
  else console.error(`INFO  run failed; buyer homes kept at ${homes}`);
}

const pass = checks.length > 0 && checks.every((c) => c.pass);
const date = new Date().toISOString();
const stem = resolve(root, `docs/evidence/e2e-${label}-${date.slice(0, 10)}`);
const outFile = existsSync(`${stem}.json`) ? `${stem}-${date.slice(11, 23).replace(/[^\d]/g, "")}.json` : `${stem}.json`;
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
writeFileSync(outFile, JSON.stringify(str({ ...evidence, pass, checks, timings }), null, 2) + "\n", { flag: "wx" });
if (deferred) savePending({ ...deferred, evidenceFile: outFile, network: name, status: "pending", createdAt: date });
console.log(JSON.stringify({ ok: pass, network: name, passed: checks.filter((c) => c.pass).length, failed: checks.filter((c) => !c.pass).map((c) => c.check), timings, evidence: outFile }, null, 2));
process.exit(pass ? 0 : 1);
