// The testnet evidence a mainnet deploy promotes from (H-0, D-40): both rails passed on the current hsp-testnet deployment
// with verified disclosures (eip3009 also with the crash rehearsal). An owner approval can permit specific pending runs.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

function disclosureVerified(j: any, labels: string[], allowPending: boolean): boolean {
  if (labels.every((label) => j[`disclosure-${label}`]?.checks?.finalized === true)) return true;
  return allowPending && j.finality?.status === "pending" && labels.every((label) =>
    j.checks.some((check: { check: string; pass: boolean }) => check.pass === true && check.check === `auditor verified the ${label} disclosure (latest block)`));
}

export function railEvidence(rail: "hsp" | "eip3009", tested: { pool: string; passport: string }, pending: readonly string[] = []): string | undefined {
  const dir = resolve(root, "docs/evidence");
  const ev = existsSync(dir) ? readdirSync(dir) : [];
  return ev.filter((f) => /^e2e-hsp-testnet-.*\.json$/.test(f)).find((f) => {
    const j = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const checks: { pass?: boolean }[] = Array.isArray(j.checks) ? j.checks : [];
    return j.pass === true && j.scenario !== "m1"
      && j.rail === rail && (rail === "hsp" || j.withCrash === true)
      && j.deployment?.pool?.toLowerCase() === tested.pool.toLowerCase()
      && j.deployment?.passport?.toLowerCase() === tested.passport.toLowerCase()
      && checks.length > 0 && checks.every((v) => v.pass === true)
      && disclosureVerified(j, ["shielded", "public"], pending.includes(f));
  });
}

/** Passing M1 rehearsals on the current hsp-testnet deployment that reuse one buyer. */
export function m1Evidence(tested: { pool: string; passport: string }, pending: readonly string[] = []): string[] {
  const dir = resolve(root, "docs/evidence");
  const ev = existsSync(dir) ? readdirSync(dir).sort() : [];
  const buyers = new Map<string, string[]>();
  for (const f of ev.filter((f) => /^e2e-hsp-testnet-m1-.*\.json$/.test(f))) {
    const j = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const buyer = j.buyer?.wallet?.toLowerCase();
    if (j.pass !== true || j.scenario !== "m1" || !buyer || !Array.isArray(j.checks) || !j.checks.length || !j.checks.every((v: { pass?: boolean }) => v.pass === true)
      || j.deployment?.pool?.toLowerCase() !== tested.pool.toLowerCase() || j.deployment?.passport?.toLowerCase() !== tested.passport.toLowerCase()
      || !disclosureVerified(j, ["shielded"], pending.includes(f))) continue;
    const runs = buyers.get(buyer) ?? [];
    runs.push(f);
    buyers.set(buyer, runs);
  }
  return [...buyers.values()].find((runs) => runs.length >= 2) ?? [];
}
