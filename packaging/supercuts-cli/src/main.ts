#!/usr/bin/env node
// supercuts <command> ... Prints JSON; exits non-zero on failure.
import { readFileSync } from "node:fs";
import { getAddress, type Hex } from "viem";
import { initCrypto, parseUnits, type Role } from "@supercuts-seoul/core";
import { BuyerCoordinator, openAgent, readConfig } from "@supercuts-seoul/coordinator";
import { createProver, ensureArtifacts } from "@supercuts-seoul/prover";
import * as cmd from "./commands.ts";
import { relayerFor } from "./relayers.ts";
import { formatError, formatHelp, formatJson, paintFor, type UsageLine } from "./format.ts";
import pkg from "../package.json" with { type: "json" };

const argv = process.argv.slice(2);
const flag = (name: string, def?: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : def; };
const has = (name: string) => argv.includes(`--${name}`);
const home = () => flag("home", process.env.SUPERCUTS_HOME) ?? (() => { throw new Error("--home or SUPERCUTS_HOME required"); })();
const policy = () => ({
  perDealLimit: parseUnits(flag("per-deal", "40")!), dailyLimit: parseUnits(flag("daily", "200")!), minCounterpartyTier: Number(flag("min-tier", "1")),
  shieldedAbove: parseUnits(flag("shielded-above", "5")!), allowPublic: !has("shielded-only"),
});
const USAGE: UsageLine[] = [
  { cmd: "init", args: "--role buyer|seller|auditor --home <dir> --network <n> [--relayer <url>] [--hsp <url>] [--handle <h>]" },
  { cmd: "passport register", args: "--handle <h> [--endpoint <url>] [--owner <addr>] [--per-deal 40 --daily 200 --min-tier 1 --shielded-above 5 --shielded-only]" },
  { cmd: "fund", args: "<fixedAmount>" },
  { cmd: "deal", args: "open|offer|counter|accept|approve|settle|status ..." },
  { cmd: "seller tags generate", args: "--handle <h> --count <n> [--seller <url>]" },
  { cmd: "seller withdraw", args: "--handle <h> --seller <url> --to <addr> [--min-piece 5] [--privacy-delay <min-max seconds>]" },
  { cmd: "proofs install", args: "[--base-url <url>] [--with-rapidsnark]" },
  { cmd: "recover", args: "" },
  { cmd: "disclose", args: "<dealId> --auditor <x25519>" },
  { cmd: "verify-disclosure", args: "<file>" },
  { cmd: "doctor", args: "" },
];
const usageText = USAGE.map((l) => `supercuts ${l.cmd} ${l.args}`.trimEnd()).join("\n");

const HELP = Symbol("help");

async function main(): Promise<unknown> {
  if (has("help") || argv[0] === "-h" || argv[0] === "help") return HELP;
  await initCrypto();
  const [c, sub, ...rest] = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--")));
  switch (c) {
    case "init": {
      const role = flag("role") as Role;
      if (!cmd.roles.includes(role)) throw new Error("--role buyer|seller|auditor");
      const network = flag("network", "local")!;
      return cmd.init(home(), { role, handle: flag("handle"), network, rpc: flag("rpc"), relayerUrl: relayerFor(network, flag("relayer")), hspUrl: flag("hsp"), deploymentFile: flag("deployment"), fundingRail: flag("rail") as "hsp" });
    }
    case "passport": return cmd.passportRegister(home(), { handle: flag("handle") ?? readConfig(home()).handle!, owner: flag("owner") ? getAddress(flag("owner")!) : undefined, endpoint: flag("endpoint"), policy: policy() });
    case "fund": return cmd.fund(home(), sub);
    case "recover": return cmd.recover(home());
    case "doctor": return cmd.doctor(home());
    case "proofs": return cmd.proofsInstall({ baseUrl: flag("base-url"), withRapidsnark: has("with-rapidsnark") });
    case "disclose": return cmd.disclose(home(), sub, flag("auditor") as Hex);
    case "verify-disclosure": return cmd.verify(home(), JSON.parse(readFileSync(sub, "utf8")).package ?? JSON.parse(readFileSync(sub, "utf8")), !has("no-finality"));
    case "seller": {
      if (sub === "tags") return cmd.sellerTagsGenerate(home(), { handle: flag("handle")!, count: Number(flag("count", "50")), seller: flag("seller") });
      if (sub === "withdraw") {
        const d = flag("privacy-delay")?.split("-").map((x) => Number(x) * 1000) as [number, number] | undefined;
        return cmd.sellerWithdraw(home(), { handle: flag("handle")!, seller: flag("seller")!, to: getAddress(flag("to")!), minPiece: flag("min-piece"), delayMs: d });
      }
      if (sub === "serve") throw new Error("self-hosted serve: run services/sellers with SELLER_AGENTS for this home's keys (see docs/runbook.md)");
      break;
    }
    case "deal": {
      const dir = await ensureArtifacts({ baseUrl: process.env.SUPERCUTS_ARTIFACTS_URL });
      const a = await openAgent(home(), { prover: createProver({ dir }) });
      const b = new BuyerCoordinator(a.ctx);
      try {
        const [x, y] = rest;
        if (sub === "open") return await b.openNegotiation(x);
        if (sub === "offer") return await b.proposeOffer(x, { serviceId: y, amount: parseUnits(flag("amount")!), mode: flag("mode") as "shielded" });
        if (sub === "counter") return await b.counterOffer(x, parseUnits(flag("amount")!));
        if (sub === "accept") return await b.acceptOffer(x);
        if (sub === "approve") return await b.approvePayment(x);
        if (sub === "settle") return await b.settleDeal(x);
        if (sub === "status") return await b.status(x);
      } finally { await a.store.db.close(); }
      break;
    }
  }
  return HELP;
}
const paint = paintFor(process.stdout);
if (has("version") || argv[0] === "-v") {
  process.stdout.write(`${pkg.version}\n`);
  process.exit(0);
}
main().then((r) => {
  // Help: readable on a terminal, the original { usage } JSON for scripts.
  if (r === HELP) process.stdout.write(`${process.stdout.isTTY ? formatHelp(pkg.version, USAGE, paint) : formatJson({ usage: usageText }, paint)}\n`);
  else process.stdout.write(`${formatJson(r, paint)}\n`);
  process.exit(0);
}, (e) => {
  const err = e as NodeJS.ErrnoException & { path?: string };
  const msg = err.code === "ENOENT" && err.path?.endsWith("config.json")
    ? `no agent home at ${err.path.slice(0, -"/config.json".length)} (run \`supercuts init\` first, or pass --home)`
    : err.message.split("\n")[0];
  process.stdout.write(`${formatError(msg, paint)}\n`);
  process.exit(1);
});
