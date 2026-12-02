// Deferred finality for remote e2e runs (`--no-finality-wait`). HSK testnet's finalized head can lag over an hour, so a run
// may skip the wait: it keeps the auditor home and the disclosure packages under ~/.supercuts/e2e-pending/<id>/ (outside
// the repo: the auditor key decrypts the packages) and `pnpm e2e:finality` verifies them later at a finalized block.
// The recheck only adds the finalized-disclosure checks to the run's evidence; every other check stays as the run left it.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PENDING_ROOT = process.env.E2E_PENDING_DIR ?? join(homedir(), ".supercuts", "e2e-pending");

export interface PendingRun {
  id: string;
  /** evidence file the recheck updates (absolute path) */
  evidenceFile: string;
  network: string;
  auditorHome: string;
  packages: { label: string; dealId: string; pkg: unknown }[];
  status: "pending" | "finalized" | "failed";
  createdAt: string;
  checkedAt?: string;
}

/** A fresh directory for one run's auditor home; the run writes its packages with `savePending` once evidence exists. */
export function pendingDir(id: string): string {
  const dir = join(PENDING_ROOT, id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

export function savePending(p: PendingRun): string {
  const file = join(pendingDir(p.id), "pending.json");
  writeFileSync(file, JSON.stringify(p, null, 2) + "\n", { mode: 0o600 });
  return file;
}

export function listPending(): { file: string; run: PendingRun }[] {
  if (!existsSync(PENDING_ROOT)) return [];
  return readdirSync(PENDING_ROOT)
    .map((d) => join(PENDING_ROOT, d, "pending.json"))
    .filter((f) => existsSync(f))
    .map((file) => ({ file, run: JSON.parse(readFileSync(file, "utf8")) as PendingRun }));
}

export type VerifyResult = { ok: boolean; checks: Record<string, boolean> } & Record<string, unknown>;
export interface EvidenceCheck { check: string; pass: boolean; detail?: unknown }

/** Applies finalized verification results to a run's evidence. Pure, so it is unit-tested; idempotent (re-applying the
 *  same results replaces the earlier finality checks instead of adding duplicates). */
export function applyFinality(ev: Record<string, unknown>, results: { label: string; v: VerifyResult }[], at: string): { evidence: Record<string, unknown>; status: PendingRun["status"] } {
  const name = (label: string) => `auditor verified the ${label} disclosure at a finalized block`;
  const checks = ((ev.checks as EvidenceCheck[] | undefined) ?? []).filter((c) => !results.some((r) => c.check === name(r.label)));
  const notYet = results.filter((r) => r.v.checks?.finalized !== true && Object.entries(r.v.checks ?? {}).every(([k, ok]) => k === "finalized" || ok));
  const out: Record<string, unknown> = { ...ev };
  if (notYet.length) {
    out.finality = { ...(ev.finality as object), status: "pending", checkedAt: at, waitingFor: notYet.map((r) => r.label) };
    return { evidence: out, status: "pending" };
  }
  for (const r of results) {
    const pass = r.v.ok === true && r.v.checks?.finalized === true;
    checks.push({ check: name(r.label), pass, ...(pass ? {} : { detail: r.v }) });
    out[`disclosure-${r.label}`] = r.v;
  }
  out.checks = checks;
  const failed = results.some((r) => !(r.v.ok === true && r.v.checks?.finalized === true));
  const finality: Record<string, unknown> = { ...(ev.finality as object), status: failed ? "failed" : "finalized", checkedAt: at };
  delete finality.waitingFor;
  out.finality = finality;
  out.pass = checks.length > 0 && checks.every((c) => c.pass);
  return { evidence: out, status: failed ? "failed" : "finalized" };
}
