// pnpm demo:setup (H-7): prepares one live demo run on hsp-testnet (HSK testnet 133, organizer USDC) for the video.
// Creates ~/.supercuts/demo/<run>/{buyer,auditor}, registers the buyer passport through the hosted relayer (tier 1 by the
// attester), funds the buyer from the HSP payer with real testnet USDC, has the seller owner upload fresh spend tags, and
// writes a Claude Code MCP config for the buyer. Until HSP QA access works, deposits use the EIP-3009 rail (the mainnet
// path) instead of HSP; the video says so on screen. Prints JSON. Never prints keys.
//
//   node scripts/demo-setup.ts [--fund 51]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import type { Address } from "viem";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { BUYER_POLICY, U } from "./lib/localnet.ts";
import { startRemotenet } from "./lib/remotenet.ts";

const root = resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const opt = (f: string, d: string) => (argv.includes(f) ? argv[argv.indexOf(f) + 1]! : d);
const fundAmount = opt("--fund", "51");

const r = await startRemotenet({ network: "hsp-testnet", rail: "eip3009" });
try {
  const run = `demo-${new Date().toISOString().slice(0, 10)}-${randomBytes(2).toString("hex")}`;
  const dir = join(homedir(), ".supercuts", "demo", run);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const base = { network: "hsp-testnet", relayerUrl: r.relayerUrl, fundingRail: "eip3009" as const, pollMs: 1_500 };

  const buyerHome = join(dir, "buyer");
  const handle = `buyer-${run.slice(-4)}`;
  await cli.init(buyerHome, { ...base, role: "buyer", handle });
  const reg = await cli.passportRegister(buyerHome, { handle, policy: BUYER_POLICY });
  const wallet = reg.wallet as Address;
  await r.setTier(wallet, 1);
  const fundTx = await r.fund(wallet, U(fundAmount));

  const auditorHome = join(dir, "auditor");
  const aud = await cli.init(auditorHome, { ...base, role: "auditor" });

  const ownerHome = join(homedir(), ".supercuts", "hosted", "testnet-owner");
  if (!existsSync(join(ownerHome, "keys", "agent.json"))) throw new Error(`no seller owner home at ${ownerHome}`);
  const seller = r.handle("nova");
  const tags = await cli.sellerTagsGenerate(ownerHome, { handle: seller, count: 10, seller: `${r.sellersUrl}/s/${seller}` });

  const mcp = {
    mcpServers: {
      supercuts: {
        command: process.execPath,
        args: [resolve(root, "mcp-server/src/stdio.ts")],
        env: { SUPERCUTS_ROLE: "buyer", SUPERCUTS_HOME: buyerHome },
      },
    },
  };
  const mcpFile = join(dir, "buyer.mcp.json");
  writeFileSync(mcpFile, JSON.stringify(mcp, null, 2) + "\n", { mode: 0o600 });

  console.log(JSON.stringify({
    run, dir, buyer: { home: buyerHome, handle, wallet, fundTx, funded: fundAmount }, auditor: { home: auditorHome, key: aud.auditorKey },
    seller: { handle: seller, url: `${r.sellersUrl}/s/${seller}`, tagsUploaded: tags.uploaded }, mcpFile, rail: "eip3009",
  }, null, 2));
} finally {
  await r.stop();
}
