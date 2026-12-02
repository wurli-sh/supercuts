// M1 (D-41, D-43): the small recycling scenario that runs on HSK mainnet, rehearsed first on hsp-testnet.
//
//   node scripts/e2e.ts hsp-testnet --rail eip3009 --scenario m1 [--no-finality-wait]
//   node scripts/e2e.ts hsk-mainnet --scenario m1 [--no-finality-wait]
//   node scripts/e2e.ts hsp-testnet --rail hsp --scenario m1 [--no-finality-wait]   (needs a successful `pnpm hsp:access`)
//
// One persistent buyer (its home outlives the run, so its keys, passport and money stay usable): pre-fund 1 through the
// relayer's EIP-3009 path, negotiate a 1.0 deal with the hosted seller pixel (offer 0.8, pixel counters with its 1.0 list
// price, buyer accepts), settle it shielded, then the seller owner withdraws the 1.0 note back to the buyer's wallet.
// Nothing stays locked, so the same 1 USDC(.e) circulates across runs and only the relayer's gas is consumed.
// Trade-off (D-41): a deal equal to a fixed withdraw piece makes the privacy leak check meaningless, so it is not run
// here; full privacy coverage stays in the testnet scenario.
//
// Buyer home: M1_BUYER_HOME, default ~/.supercuts/hosted/<network>-m1-buyer. On hsk-mainnet a new home takes its wallet
// key from ~/.supercuts/wallets/mainnet-buyer.json (the owner funds that address with USDC.e only, D-26). On hsp-testnet
// the funder (HSP payer) tops the buyer up to 1 when needed. Seller owner home: SELLER_OWNER_HOME, default
// ~/.supercuts/hosted/<testnet|mainnet>-owner. Mainnet also needs config/approvals.json (H-0) and a relayer gas floor.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { decodeEventLog, formatEther, isAddressEqual, parseEther, type Address, type Hex } from "viem";
import { formatUnits, isFixedAmount, MAX_HSP_FEE } from "@supercuts-seoul/core";
import { HttpRelayer, openAgent } from "@supercuts-seoul/coordinator";
import { NoteWallet } from "@supercuts-seoul/shielded";
import { Contracts, erc20Abi } from "@supercuts-seoul/evm";
import { connect, runDeal, verifyPackage, type ToolClient } from "../agents/src/index.ts";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { BUYER_POLICY, U } from "./lib/localnet.ts";
import { eventsSince, startRemotenet, walletAccount, type RemoteNetwork, type Remotenet } from "./lib/remotenet.ts";
import { pendingDir, savePending } from "./lib/deferred-finality.ts";
import { hspPreflight, type Tunnel } from "./lib/hsp-tunnel.ts";
import { loadApprovals } from "./lib/ops.ts";

const root = resolve(import.meta.dirname, "..");
const name = process.argv[2] as RemoteNetwork;
const argv = process.argv.slice(3);
const flag = (f: string) => argv.includes(f);
const opt = (f: string) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
if (name !== "hsp-testnet" && name !== "hsk-mainnet") throw new Error("M1 runs on hsp-testnet (rehearsal) or hsk-mainnet");
const rail = (opt("--rail") ?? "eip3009") as "eip3009" | "hsp";
if (rail !== "eip3009" && rail !== "hsp") throw new Error("--rail must be eip3009 or hsp");
// On hsp-testnet the 1 can also arrive through HSP: the buyer pays an HSP order into the vault. HSP's token total carries a
// small fee on top (<= MAX_HSP_FEE), so the buyer is topped up by that much and ends short of it.
if (rail === "hsp" && name !== "hsp-testnet") throw new Error("M1 over HSP runs on hsp-testnet only (mainnet's deposit path is eip3009)");
if (flag("--with-crash")) throw new Error("M1 has no crash runs; use the testnet scenario for crash recovery");
const mainnet = name === "hsk-mainnet";
const finalityWaitMin = flag("--no-finality-wait") ? 0 : Number(process.env.E2E_FINALITY_MIN ?? 120);
const label = rail === "hsp" ? `${name}-m1-hsp` : `${name}-m1`;

// scenario (D-43): 1 in, 1.0 deal negotiated from 0.8, 1 back out
const M1 = { prefund: "1", seller: "pixel" as const, serviceId: "sticker", offer: "0.8", price: "1", minPiece: "1", payback: "1" };
// relayer gas floor on mainnet at 500 gwei (D-41/D-42): claim ~0.49 + transfer ~0.68 + withdraw ~0.46 HSK, plus passport
// register and setTier on a first run. Below this the run refuses before moving any money.
const MAINNET_RELAYER_MIN_HSK = "2.5";

const checks: { check: string; pass: boolean; detail?: unknown }[] = [];
const timings: Record<string, number> = {};
const str = (v: unknown) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
const evidence: Record<string, unknown> = { network: name, scenario: "m1", rail, date: new Date().toISOString(), amounts: M1, txs: {} as Record<string, unknown> };
const check = (c: string, pass: boolean, detail?: unknown) => { checks.push({ check: c, pass, detail: pass ? undefined : str(detail) }); console.error(`${pass ? "PASS" : "FAIL"}  ${c}${pass ? "" : ` ${JSON.stringify(str(detail))?.slice(0, 300)}`}`); };
const time = async <T>(k: string, fn: () => Promise<T>) => { const t0 = Date.now(); try { return await fn(); } finally { timings[k] = Date.now() - t0; } };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A persistent buyer home. On mainnet a new home adopts the mainnet buyer wallet's key, so the funded address is the agent. */
function ensureBuyerKeys(home: string) {
  const keyFile = join(home, "keys", "agent.json");
  if (existsSync(keyFile) || !mainnet) return;
  const w = walletAccount("mainnet-buyer");
  const j = JSON.parse(readFileSync(join(homedir(), ".supercuts/wallets/mainnet-buyer.json"), "utf8")) as { privateKey?: Hex; private_key?: Hex };
  mkdirSync(join(home, "keys"), { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  writeFileSync(keyFile, JSON.stringify({ wallet: j.privateKey ?? j.private_key, noteKey: `0x${randomBytes(32).toString("hex")}`, transport: `0x${randomBytes(32).toString("hex")}` }, null, 2), { mode: 0o600 });
  console.error(`INFO  new M1 buyer home adopts the mainnet buyer wallet ${w.address}`);
}

let rn: Remotenet | undefined;
let hspTunnel: Tunnel | undefined;
const clients: ToolClient[] = [];
const scratch = mkdtempSync(join(tmpdir(), `sc-e2e-${label}-`));
let deferred: { id: string; auditorHome: string; packages: { label: string; dealId: string; pkg: unknown }[] } | undefined;
try {
  if (mainnet) {
    const ap = loadApprovals();
    if (!ap.ok) throw new Error(`H-0: ${ap.errors.join("; ")}`);
    if (U(M1.price) > U(String(ap.approvals.maxMainnetSpendUsdc))) throw new Error(`M1 deal ${M1.price} exceeds maxMainnetSpendUsdc`);
  }
  rn = await time("boot", () => startRemotenet({ network: name, rail }));
  if (rail === "hsp") hspTunnel = await hspPreflight(root);
  const r = rn;
  evidence.deployment = { pool: r.d.pool, passport: r.d.passport, asset: r.d.asset, relayer: r.d.relayer, chainId: r.net.chainId };
  evidence.endpoints = { relayer: r.relayerUrl, sellers: r.sellersUrl };
  const relayer = new HttpRelayer(r.relayerUrl);
  const rh = (await relayer.health()) as { ok?: boolean; network?: string; chainId?: number };
  check(`relayer health (serves ${name})`, rh.ok === true && rh.network === name && rh.chainId === r.net.chainId, rh);
  if (rh.network !== name) throw new Error(`the hosted relayer serves ${rh.network}, not ${name}`);
  const gasBefore = await r.pub.getBalance({ address: r.relayerAddress });
  if (mainnet && gasBefore < parseEther(MAINNET_RELAYER_MIN_HSK)) throw new Error(`relayer holds ${formatEther(gasBefore)} HSK; M1 needs >= ${MAINNET_RELAYER_MIN_HSK}`);

  const ownerHome = process.env.SELLER_OWNER_HOME ?? join(homedir(), ".supercuts", "hosted", mainnet ? "mainnet-owner" : "testnet-owner");
  if (!existsSync(join(ownerHome, "keys", "agent.json"))) throw new Error(`no seller owner home at ${ownerHome}; run pnpm provision:render --apply`);
  const base = { network: name, relayerUrl: r.relayerUrl, fundingRail: rail, ...(rail === "hsp" ? { hspUrl: r.hspUrl } : {}), pollMs: 1_500 };
  const pixel = r.handle(M1.seller);
  const sellerUrl = `${r.sellersUrl}/s/${pixel}`;
  const env = { SUPERCUTS_ARTIFACTS_DIR: r.artifactsDir, SUPERCUTS_MCP_APPROVALS: "owner-preauthorized" }; // scripted run = test owner

  // 0. the persistent buyer: create, register and tier it once; later runs reuse it as is
  const buyerHome = process.env.M1_BUYER_HOME ?? join(homedir(), ".supercuts", "hosted", `${label}-buyer`);
  ensureBuyerKeys(buyerHome);
  const init = await cli.init(buyerHome, { ...base, role: "buyer" });
  const buyer = init.wallet as Address;
  evidence.buyer = { wallet: buyer, newHome: init.created };
  let A = await connect("buyer", buyerHome, env); clients.push(A);
  let acct = await A.call<{ handle: string | null; tier: number | null; tokenBalance: string; shieldedBalance: string }>("get_my_account");
  if (!acct.handle) {
    const handle = `m1-${buyer.slice(2, 8).toLowerCase()}`;
    const reg = await cli.passportRegister(buyerHome, { handle, policy: BUYER_POLICY });
    (evidence.txs as Record<string, unknown>).passportRegister = reg.txHash;
    await r.setTier(buyer, 1);
    await A.close(); A = await connect("buyer", buyerHome, env); clients.push(A);
    acct = await A.call("get_my_account");
  }
  check("buyer passport is registered at tier 1", Boolean(acct.handle) && acct.tier === 1, acct);
  evidence.buyer = { ...(evidence.buyer as object), handle: acct.handle };

  // 1. money: the buyer needs 1 to pre-fund unless an interrupted earlier run already left it private
  const ctr = new Contracts(r.pub, r.d);
  const privateStart = U(acct.shieldedBalance);
  let pub0 = await ctr.balanceOf(buyer);
  const need = U(M1.prefund) + (rail === "hsp" ? MAX_HSP_FEE : 0n);
  if (privateStart < U(M1.prefund) && pub0 < need) {
    if (mainnet) throw new Error(`mainnet buyer ${buyer} holds ${formatUnits(pub0)} USDC.e; the owner sends it ${M1.prefund}`);
    (evidence.txs as Record<string, unknown>).topUp = { tx: await r.fund(buyer, need - pub0), amount: formatUnits(need - pub0) };
    pub0 = await ctr.balanceOf(buyer);
  }
  const startTotal = pub0 + privateStart;
  evidence.buyerStart = { public: formatUnits(pub0), private: formatUnits(privateStart) };

  // 2. the hosted seller keeps state across runs: sweep earlier runs' whole notes so step 5 sees only this deal's note
  const tags = await cli.sellerTagsGenerate(ownerHome, { handle: pixel, count: 5, seller: sellerUrl });
  check("owner generated spend secrets locally and uploaded only tags", tags.uploaded === 5, tags);
  const sweep = await cli.sellerWithdraw(ownerHome, { handle: pixel, seller: sellerUrl, to: mainnet ? buyer : r.funder.address, minPiece: M1.minPiece });
  evidence.preRunSweep = sweep;
  console.error(`INFO  swept ${(sweep.rounds as unknown[]).length} leftover withdraw round(s) from earlier runs`);

  // 3. pre-fund 1 (EIP-3009 authorization signed by the buyer, submitted and claimed by the relayer)
  if (privateStart < U(M1.prefund)) {
    const pre = await time("deposit", () => A.call<{ claimTx: Hex; fundingTx: Hex; rail: string; vault: Address }>("prefund", { amount: M1.prefund }));
    check(`prefund ${M1.prefund} via ${rail}: vault funded and claimed`, pre.rail === rail && Boolean(pre.claimTx), pre);
    evidence.prefund = pre;
  } else evidence.prefund = `skipped: ${formatUnits(privateStart)} already private from an interrupted run`;

  // 4. negotiate and settle: offer 0.8 -> pixel counters 1.0 -> accept -> shielded transfer -> delivery
  const deal = await time("pre-funded-deal", () => runDeal(A, { seller: pixel, serviceId: M1.serviceId, offer: M1.offer, maxPrice: M1.price }));
  check(`negotiated deal delivered (offer ${M1.offer}, counter ${M1.price}, shielded)`, deal.state === "delivered" && deal.steps.map((s) => s.tool).join() === "propose_offer,accept_offer,settle_deal" && deal.settlement?.kind === "shielded", deal);
  evidence.deal = deal;
  acct = await A.call("get_my_account");
  check("buyer has no private balance left", U(acct.shieldedBalance) === privateStart + (privateStart < U(M1.prefund) ? U(M1.prefund) : 0n) - U(M1.price), acct);

  // 5. the seller owner withdraws the 1.0 note to the buyer's wallet (the money goes round)
  const privateBefore = await (async () => {
    const o = await openAgent(ownerHome);
    try {
      const wallet = (await A.call<{ wallet: Address }>("get_passport", { who: pixel })).wallet;
      const pass = await o.ctx.passport(wallet);
      return await new NoteWallet(o.store, { chainId: BigInt(r.net.chainId), pool: r.d.pool, verifierVersion: BigInt(r.d.verifierVersion), asset: r.d.asset }, pass!.noteKey).balance();
    } finally { await o.store.db.close(); }
  })();
  const before = await ctr.balanceOf(buyer);
  const wd = await time("seller-withdraw", () => cli.sellerWithdraw(ownerHome, { handle: pixel, seller: sellerUrl, to: buyer, minPiece: M1.minPiece }));
  check(`owner withdraw ${M1.payback} to the buyer, nothing left private`, (wd.rounds as { amount: string }[]).map((x) => x.amount).join() === M1.payback && U(wd.remainderPrivate as string) === privateBefore, { ...wd, privateBefore: formatUnits(privateBefore) });
  check(`buyer received ${M1.payback} back`, (await ctr.balanceOf(buyer)) - before === U(M1.payback));
  evidence.withdraw = wd;
  const end = await ctr.balanceOf(buyer);
  acct = await A.call("get_my_account");
  const fee = startTotal - (end + U(acct.shieldedBalance));
  check(rail === "hsp" ? "buyer ends with what it started with, less HSP's fee (the 1 recycles)" : "buyer ends with what it started with (the 1 recycles)", rail === "hsp" ? fee >= 0n && fee <= MAX_HSP_FEE : fee === 0n, { fee: formatUnits(fee), start: formatUnits(startTotal), endPublic: formatUnits(end), endPrivate: acct.shieldedBalance });
  evidence.buyerEnd = { public: formatUnits(end), private: acct.shieldedBalance };

  // 6. disclosure to a fresh auditor: verified now, and at a finalized block (now or later via pnpm e2e:finality)
  const deferId = `${label}-${new Date().toISOString().slice(0, 10)}-${r.runId}`;
  const auditorHome = finalityWaitMin > 0 ? join(scratch, "auditor") : join(pendingDir(deferId), "auditor");
  const aud = await cli.init(auditorHome, { ...base, role: "auditor" });
  const D = await connect("auditor", auditorHome, env); clients.push(D);
  const { package: pkg } = await A.call<{ package: unknown }>("disclose_deal", { dealId: deal.dealId, auditorKey: aud.auditorKey });
  const v0 = await verifyPackage(D, pkg, false);
  check("auditor verified the shielded disclosure (latest block)", v0.ok === true, v0);
  if (finalityWaitMin > 0) {
    const until = Date.now() + finalityWaitMin * 60_000;
    let v = await verifyPackage(D, pkg, true);
    while (!(v.ok && v.checks.finalized) && Date.now() < until) { await sleep(60_000); v = await verifyPackage(D, pkg, true); }
    check("auditor verified the shielded disclosure at a finalized block", v.ok === true && v.checks.finalized === true, v);
    evidence["disclosure-shielded"] = v;
  } else {
    deferred = { id: deferId, auditorHome, packages: [{ label: "shielded", dealId: deal.dealId, pkg }] };
    evidence.finality = { status: "pending", deferred: deferId, recheck: "pnpm e2e:finality" };
  }

  // 7. pool and journal invariants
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
  await A.close();
  const ag = await openAgent(buyerHome);
  try {
    const notes = await ag.store.listNotes(["pending-insert", "spendable", "reserved", "spent"]);
    check("note states: no reserved or pending-insert notes remain", notes.every((n) => n.status === "spendable" || n.status === "spent"), notes.map((n) => n.status));
    check("no open or duplicate operations in the buyer journal", (await ag.store.listOps()).length === 0);
  } finally { await ag.store.db.close(); }

  // 8. D-28 budgets and the relayer's gas for one M1 run (sizes mainnet funding)
  check("budget: pre-funded deal <= 60 s", timings["pre-funded-deal"] <= 60_000, timings["pre-funded-deal"]);
  check("budget: full seller withdraw <= 60 s", timings["seller-withdraw"] <= 60_000, timings["seller-withdraw"]);
  const gasAfter = await r.pub.getBalance({ address: r.relayerAddress });
  evidence.relayerGas = { before: formatEther(gasBefore), after: formatEther(gasAfter), spent: formatEther(gasBefore - gasAfter), note: "includes the pre-run sweep and any first-run passport txs" };
  evidence.explorer = r.net.explorer;
} catch (e) {
  check("scenario ran to completion", false, (e as Error).stack?.split("\n").slice(0, 6).join(" | "));
} finally {
  hspTunnel?.close();
  for (const c of clients) await c.close().catch(() => {});
  await rn?.stop().catch(() => {});
  rmSync(scratch, { recursive: true, force: true });
}

const pass = checks.length > 0 && checks.every((c) => c.pass);
const date = new Date().toISOString();
const stem = resolve(root, `docs/evidence/e2e-${label}-${date.slice(0, 10)}`);
const outFile = existsSync(`${stem}.json`) ? `${stem}-${date.slice(11, 23).replace(/[^\d]/g, "")}.json` : `${stem}.json`;
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
writeFileSync(outFile, JSON.stringify(str({ ...evidence, pass, checks, timings }), null, 2) + "\n", { flag: "wx" });
if (deferred) savePending({ ...deferred, evidenceFile: outFile, network: name, status: "pending", createdAt: date });
console.log(JSON.stringify({ ok: pass, network: name, scenario: "m1", passed: checks.filter((c) => c.pass).length, failed: checks.filter((c) => !c.pass).map((c) => c.check), timings, evidence: outFile }, null, 2));
process.exit(pass ? 0 : 1);
