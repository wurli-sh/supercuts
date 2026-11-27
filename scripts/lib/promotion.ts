// The testnet evidence a mainnet deploy promotes from (H-0, D-40): both rails passed on the current hsp-testnet deployment
// with finalized disclosures (eip3009 also with the crash rehearsal). Shared by deploy.ts and mainnet-preflight.ts.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

export function railEvidence(rail: "hsp" | "eip3009", tested: { pool: string; passport: string }): string | undefined {
  const dir = resolve(root, "docs/evidence");
  const ev = existsSync(dir) ? readdirSync(dir) : [];
  return ev.filter((f) => /^e2e-hsp-testnet-.*\.json$/.test(f)).find((f) => {
    const j = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const checks = j.checks && typeof j.checks === "object" ? Object.values(j.checks) : [];
    return j.pass === true && j.scenario !== "m1"
      && j.rail === rail && (rail === "hsp" || j.withCrash === true)
      && j["disclosure-shielded"]?.checks?.finalized === true
      && j["disclosure-public"]?.checks?.finalized === true
      && j.deployment?.pool?.toLowerCase() === tested.pool.toLowerCase()
      && j.deployment?.passport?.toLowerCase() === tested.passport.toLowerCase()
      && checks.length > 0 && checks.every((v) => (v as { pass?: boolean }).pass === true);
  });
}

/** Passing M1 rehearsals on the current hsp-testnet deployment (finalized disclosure), oldest first. */
export function m1Evidence(tested: { pool: string }): string[] {
  const dir = resolve(root, "docs/evidence");
  const ev = existsSync(dir) ? readdirSync(dir).sort() : [];
  return ev.filter((f) => /^e2e-hsp-testnet-m1-.*\.json$/.test(f)).filter((f) => {
    const j = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    return j.pass === true && j["disclosure-shielded"]?.checks?.finalized === true && j.deployment?.pool?.toLowerCase() === tested.pool.toLowerCase();
  });
}
