// pnpm e2e:finality: verifies the disclosures of remote e2e runs that skipped the finality wait (`--no-finality-wait`).
// For each pending run under ~/.supercuts/e2e-pending/ it asks the run's own auditor (verify_disclosure, finalized
// required) once, without waiting. When every disclosure is final it records the finalized checks in the run's evidence
// file and recomputes `pass`. Safe to repeat: finalized runs are skipped, unfinalized runs stay pending.
// `pnpm e2e:finality [<run id | evidence file>]` checks pending runs; `--list` shows every deferred run and its status.
// Waiting runs also report chain progress: settlement block vs finalized head (blocksToGo).
// Exit 0 when nothing is left pending or failed, 2 while some run is still waiting for finality, 1 on a failed check.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { createPublicClient, http, type Hash } from "viem";
import { connect, verifyPackage } from "../agents/src/index.ts";
import { applyFinality, listPending, savePending, type VerifyResult } from "./lib/deferred-finality.ts";

const root = resolve(import.meta.dirname, "..");
const only = process.argv.slice(2).find((a) => !a.startsWith("--"));
const all = listPending();
if (process.argv.includes("--list")) { console.log(JSON.stringify(all.map(({ run }) => ({ id: run.id, status: run.status, evidence: relative(root, run.evidenceFile), checkedAt: run.checkedAt ?? null })), null, 2)); process.exit(0); }
const runs = all.filter(({ run }) => run.status === "pending" && (!only || run.id === only || run.evidenceFile.endsWith(only)));
const report: Record<string, unknown>[] = [];
const nets = JSON.parse(readFileSync(resolve(root, "config/networks.json"), "utf8")).networks;

/** Settlement blocks vs the chain's finalized head, so a waiting run says how far it has to go. */
async function chainProgress(network: string, ev: Record<string, unknown>) {
  const pub = createPublicClient({ transport: http(nets[network].rpc, { timeout: 20_000 }) });
  const fin = await pub.getBlock({ blockTag: "finalized" });
  const latest = await pub.getBlockNumber();
  const deals = Object.entries({ shielded: (ev.shieldedDeal ?? ev.deal) as { settlement?: { txHash?: Hash } } | undefined, public: ev.publicDeal as { settlement?: { txHash?: Hash } } | undefined })
    .filter(([, d]) => d?.settlement?.txHash);
  const out = [];
  for (const [label, d] of deals) {
    const rc = await pub.getTransactionReceipt({ hash: d!.settlement!.txHash! });
    out.push({ label, settlementBlock: Number(rc.blockNumber), blocksToGo: Math.max(0, Number(rc.blockNumber - fin.number)) });
  }
  return { latest: Number(latest), finalized: Number(fin.number), finalizedLagBlocks: Number(latest - fin.number), deals: out };
}
let waiting = 0, failed = 0;

for (const { run } of runs) {
  if (!existsSync(run.evidenceFile)) { report.push({ id: run.id, error: `evidence file ${run.evidenceFile} missing` }); failed++; continue; }
  const D = await connect("auditor", run.auditorHome, {});
  try {
    const results: { label: string; v: VerifyResult }[] = [];
    for (const p of run.packages) results.push({ label: p.label, v: (await verifyPackage(D, p.pkg, true)) as VerifyResult });
    const at = new Date().toISOString();
    const ev = JSON.parse(readFileSync(run.evidenceFile, "utf8")) as Record<string, unknown>;
    const { evidence, status } = applyFinality(ev, results, at);
    writeFileSync(run.evidenceFile, JSON.stringify(evidence, null, 2) + "\n");
    savePending({ ...run, status, checkedAt: at });
    if (status === "pending") waiting++;
    if (status === "failed") failed++;
    const chain = status === "pending" ? await chainProgress(run.network, ev).catch((e) => ({ error: (e as Error).message })) : undefined;
    report.push({ id: run.id, evidence: relative(root, run.evidenceFile), status, pass: evidence.pass, deals: results.map((r) => ({ label: r.label, ok: r.v.ok, finalized: r.v.checks?.finalized })), ...(chain ? { chain } : {}) });
  } finally { await D.close().catch(() => {}); }
}
console.log(JSON.stringify({ checked: runs.length, waiting, failed, runs: report }, null, 2));
process.exit(failed ? 1 : waiting ? 2 : 0);
