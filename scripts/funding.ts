// pnpm funding:plan   -> every wallet, network, asset and minimum the owner must fund (H-2, H-3). No RPC calls.
// pnpm funding:status [--network <name>] [--wait <seconds>]
//   -> reads balances on chain and compares with the plan. --wait polls every 30 s until all pass or the timeout ends
//      (plan §0 rule 4: waiting on a human means polling, not asking). Exit 1 while anything is short.
import { fundingStatus, loadFunding, out, validateFunding } from "./lib/ops.ts";

const [mode, ...rest] = process.argv.slice(2);
const arg = (k: string) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : undefined);
const f = loadFunding();
const errors = validateFunding(f);
if (errors.length) out({ ok: false, errors }, false);

if (mode === "plan") {
  out({
    ok: true,
    note: "A human funds these; an agent never funds its own wallet. Testnet-only wallets are never funded on mainnet.",
    plan: f.requirements.map((r) => ({
      step: r.step, network: r.network, wallet: r.wallet, address: f.wallets[r.wallet].address ?? `(create: ${f.wallets[r.wallet].create})`,
      asset: r.asset === "native" ? "native HSK" : `${f.tokens[r.asset].symbol} ${f.tokens[r.asset].address}`, min: r.min, why: r.why,
    })),
  }, true);
} else if (mode === "status") {
  const network = arg("--network");
  const waitS = Number(arg("--wait") ?? 0);
  const deadline = Date.now() + waitS * 1000;
  for (;;) {
    const rows = await fundingStatus(f, network);
    const ok = rows.length > 0 && rows.every((r) => r.ok);
    if (ok || Date.now() >= deadline) {
      out({
        ok, network: network ?? "all",
        rows: rows.map((r) => ({ step: r.step, network: r.network, wallet: r.wallet, address: r.address, have: r.have, min: r.min, unit: r.unit, ok: r.ok, ...(r.note ? { note: r.note } : {}) })),
        missing: rows.filter((r) => !r.ok).map((r) => `${r.wallet} on ${r.network}: needs ${r.min} ${r.unit}${r.have !== null ? `, has ${r.have}` : ""}${r.note ? ` (${r.note})` : ""}`),
      }, ok);
    }
    console.error(`waiting for funding: ${rows.filter((r) => !r.ok).length} short; re-checking in 30 s`);
    await new Promise((r) => setTimeout(r, 30_000));
  }
} else {
  out({ ok: false, error: "usage: funding.ts plan | status [--network <name>] [--wait <seconds>]" }, false);
}
