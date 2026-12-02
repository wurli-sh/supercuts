// node scripts/hsp-onchain-evidence.ts [--out docs/evidence/hsp-payments-onchain-<date>.json]
// Lists every USDC payment that HSP's gateway submitted for Supercuts on HSK testnet (chain 133), read from the chain
// itself, not from our own logs. A payment counts as HSP when its transaction was sent by the HSP gateway relayer;
// direct EIP-3009 runs are sent by our relayer and are counted separately.
//
// Sources: the payer wallet that seeds each run's buyer (AGENTS.md, Wallets), the buyers it funded, and their outgoing
// USDC transfers. Each payment is classified by its recipient: a shielded-pool deposit vault (it later released its
// balance to the pool), the demo seller (a public deal), or the deployer (the 2026-11-27 access probe).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./lib/ops.ts";

const API = "https://testnet-explorer.hskchain.net/api/v2";
const EXPLORER = "https://testnet-explorer.hskchain.net";
/** HSP payer wallet (testnet only). Public address, AGENTS.md. */
const PAYER = "0xb3ae212fc18a0551e64981a873a6af3ee996e979";
/** The relayer HSP's gateway sends transferWithAuthorization from on chain 133, observed on every HSP payment. */
export const HSP_GATEWAY = "0x85afd346143690afbec392524a8bae1e9ea8f500";
/** hsp-testnet pools replaced by a redeploy (git history of config/deployments/hsp-testnet.json). Vaults funded before
 *  the redeploy released into these. 0xB8C0…2275 was replaced on 2026-11-27 by commit b0b14fe (tested Poseidon build). */
const PREVIOUS_POOLS = ["0xb8c02b8e2a3dc50fc6a9ff56f666d564d5782275"];

type Transfer = { from: { hash: string }; to: { hash: string }; total: { value: string; decimals: string | null }; transaction_hash: string; timestamp: string; block_number: number; token: { address_hash?: string; address?: string; symbol: string } };

async function get<T>(path: string): Promise<T> {
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}${path}`, { headers: { "user-agent": "supercuts-evidence" }, signal: AbortSignal.timeout(30_000) });
    if (r.ok) return (await r.json()) as T;
    if (i >= 3) throw new Error(`${path}: HTTP ${r.status}`);
    await new Promise((s) => setTimeout(s, 1_000 * (i + 1)));
  }
}

async function transfers(address: string): Promise<Transfer[]> {
  const out: Transfer[] = [];
  let query = "type=ERC-20";
  for (;;) {
    const page = await get<{ items: Transfer[]; next_page_params: Record<string, string | number> | null }>(`/addresses/${address}/token-transfers?${query}`);
    out.push(...page.items);
    if (!page.next_page_params) return out;
    query = `type=ERC-20&${new URLSearchParams(Object.entries(page.next_page_params).map(([k, v]) => [k, String(v)]))}`;
  }
}

const senders = new Map<string, string>();
async function sender(tx: string) {
  if (!senders.has(tx)) senders.set(tx, (await get<{ from: { hash: string } }>(`/transactions/${tx}`)).from.hash.toLowerCase());
  return senders.get(tx)!;
}

/** Flow ids recorded by our own run reports, keyed by payment tx hash, so the on-chain list joins the HSP records. */
function knownFlows(): Map<string, { flowId: string; file: string }> {
  const dir = resolve(root, "docs/evidence");
  const found = new Map<string, { flowId: string; file: string }>();
  // Skip this script's own output, so a regenerated report never cites itself.
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("hsp-payments-onchain-"))) {
    const walk = (o: unknown): void => {
      if (Array.isArray(o)) return o.forEach(walk);
      if (!o || typeof o !== "object") return;
      const rec = o as Record<string, unknown>;
      const flowId = (rec.flowId ?? rec.flow_id) as string | undefined;
      const tx = (rec.fundingTx ?? rec.tx ?? rec.txHash ?? rec.tx_hash ?? rec.transactionHash) as string | undefined;
      if (typeof flowId === "string" && typeof tx === "string" && /^0x[0-9a-fA-F]{64}$/.test(tx)) found.set(tx.toLowerCase(), { flowId, file });
      Object.values(rec).forEach(walk);
    };
    walk(JSON.parse(readFileSync(resolve(dir, file), "utf8")));
  }
  return found;
}

if (import.meta.main) {
  const deployment = JSON.parse(readFileSync(resolve(root, "config/deployments/hsp-testnet.json"), "utf8"));
  const pool = String(deployment.pool).toLowerCase();
  const deployer = String(deployment.deployer).toLowerCase();
  const asset = String(deployment.asset).toLowerCase();
  const pools = [pool, ...PREVIOUS_POOLS];
  const flows = knownFlows();

  // Wallets the payer funded (per-run buyers) plus the payer itself (it paid the probe directly).
  const payerOut = (await transfers(PAYER)).filter((t) => t.from.hash.toLowerCase() === PAYER);
  const wallets = [PAYER, ...new Set(payerOut.map((t) => t.to.hash.toLowerCase()))];

  const hsp: Record<string, unknown>[] = [];
  let direct = 0;
  for (const w of wallets) {
    for (const t of await transfers(w)) {
      if (t.from.hash.toLowerCase() !== w) continue;
      const token = (t.token.address_hash ?? t.token.address ?? "").toLowerCase();
      if (token !== asset) continue;
      const tx = t.transaction_hash.toLowerCase();
      const from = await sender(tx);
      if (w === PAYER && from === PAYER) continue; // the payer seeding a buyer, not a payment
      if (from !== HSP_GATEWAY) { direct++; continue; }
      const to = t.to.hash.toLowerCase();
      let type = "public-payment";
      let claim: string | undefined;
      let intoPool: string | undefined;
      if (to === deployer) type = "access-probe";
      else {
        const released = (await transfers(to)).find((x) => x.from.hash.toLowerCase() === to && pools.includes(x.to.hash.toLowerCase()));
        if (released) { type = "shielded-pool-funding"; claim = released.transaction_hash; intoPool = released.to.hash.toLowerCase(); }
      }
      const flow = flows.get(tx);
      hsp.push({
        type, tx: t.transaction_hash, from: HSP_GATEWAY, payer: w, payee: to,
        amountRaw: t.total.value, amountUsdc: (Number(t.total.value) / 1e6).toFixed(6),
        block: t.block_number, time: t.timestamp,
        ...(claim ? { poolClaimTx: claim, pool: intoPool } : {}),
        ...(flow ? { flowId: flow.flowId, runReport: `docs/evidence/${flow.file}` } : {}),
        link: `${EXPLORER}/tx/${t.transaction_hash}`,
      });
    }
  }
  hsp.sort((a, b) => Number(a.block) - Number(b.block));
  // The explorer reads only the current pool: its deposits are vaults released into it, and its public deals are the ones
  // paid after it was deployed (recordPublicSettlement went to it).
  const deployedAt = Number(deployment.deployedAtOrBeforeBlock ?? 0);
  for (const p of hsp) p.inCurrentPool = p.pool === pool || (p.type === "public-payment" && Number(p.block) >= deployedAt);
  const count = (k: string, list = hsp) => list.filter((p) => p.type === k).length;
  const current = hsp.filter((p) => p.inCurrentPool);
  const report = {
    network: "hsp-testnet",
    chainId: 133,
    generatedAt: new Date().toISOString(),
    method: "Read from the chain via the HSK testnet Blockscout API. A payment is an HSP payment when its transaction sender is HSP's gateway relayer. Recipients are classified as a shielded-pool deposit vault (it released its balance to the current or an earlier hsp-testnet pool; poolClaimTx), the demo seller (public deal) or the deployer (access probe).",
    hspGateway: HSP_GATEWAY,
    payerWallet: PAYER,
    pool,
    previousPools: PREVIOUS_POOLS,
    asset,
    currentPool: { hspPayments: current.length, shieldedPoolFundings: count("shielded-pool-funding", current), publicPayments: count("public-payment", current) },
    totals: { hspPayments: hsp.length, shieldedPoolFundings: count("shielded-pool-funding"), publicPayments: count("public-payment"), accessProbes: count("access-probe"), directEip3009Payments: direct },
    payments: hsp,
  };
  const outArg = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1]! : `docs/evidence/hsp-payments-onchain-${report.generatedAt.slice(0, 10)}.json`;
  writeFileSync(resolve(root, outArg), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ currentPool: report.currentPool, totals: report.totals }));
}
