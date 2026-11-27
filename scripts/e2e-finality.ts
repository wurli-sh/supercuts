// pnpm e2e:finality: verifies the disclosures of remote e2e runs that skipped the finality wait (`--no-finality-wait`).
// For each pending run under ~/.supercuts/e2e-pending/ it asks the run's own auditor (verify_disclosure, finalized
// required) once, without waiting. When every disclosure is final it records the finalized checks in the run's evidence
// file and recomputes `pass`. Safe to repeat: finalized runs are skipped, unfinalized runs stay pending.
// Exit 0 when nothing is left pending or failed, 2 while some run is still waiting for finality, 1 on a failed check.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { connect, verifyPackage } from "../agents/src/index.ts";
import { applyFinality, listPending, savePending, type VerifyResult } from "./lib/deferred-finality.ts";

const root = resolve(import.meta.dirname, "..");
const only = process.argv[2];
const runs = listPending().filter(({ run }) => run.status === "pending" && (!only || run.id === only || run.evidenceFile.endsWith(only)));
const report: Record<string, unknown>[] = [];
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
    report.push({ id: run.id, evidence: relative(root, run.evidenceFile), status, pass: evidence.pass, deals: results.map((r) => ({ label: r.label, ok: r.v.ok, finalized: r.v.checks?.finalized })) });
  } finally { await D.close().catch(() => {}); }
}
console.log(JSON.stringify({ checked: runs.length, waiting, failed, runs: report }, null, 2));
process.exit(failed ? 1 : waiting ? 2 : 0);
