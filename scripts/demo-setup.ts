// pnpm demo:setup (H-7): prepares one live demo run for the video.
// hsp-testnet (HSK testnet 133, organizer USDC): creates ~/.supercuts/demo/<run>/{buyer,auditor}, registers the buyer
// passport through the hosted relayer (tier 1 by the attester), funds the buyer from the HSP payer with real testnet
// USDC, has the seller owner upload fresh spend tags, and writes a Claude Code MCP config for the buyer. With --rail hsp
// the buyer deposits through an HSP order; its MCP server reaches HSP through the D-38 tunnel at --hsp-proxy (default
// http://127.0.0.1:18888, opened separately with `ssh -N -L 18888:127.0.0.1:8888`).
// hsk-mainnet: reuses the persistent M1 buyer home (~/.supercuts/hosted/hsk-mainnet-m1-buyer, the funded mainnet buyer
// wallet, D-41); nothing is funded; the mainnet owner uploads a few pixel tags. EIP-3009 only (HSP has no mainnet).
// Prints JSON. Never prints keys.
//
//   node scripts/demo-setup.ts [--network hsp-testnet|hsk-mainnet] [--rail hsp|eip3009] [--fund 51] [--seller nova]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import type { Address } from "viem";
import * as cli from "../packaging/supercuts-cli/src/commands.ts";
import { BUYER_POLICY, U } from "./lib/localnet.ts";
import { startRemotenet, walletAccount } from "./lib/remotenet.ts";

const root = resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const opt = (f: string, d: string) => (argv.includes(f) ? argv[argv.indexOf(f) + 1]! : d);
const fundAmount = opt("--fund", "51");
const netName = opt("--network", "hsp-testnet") as "hsp-testnet" | "hsk-mainnet";
if (netName !== "hsp-testnet" && netName !== "hsk-mainnet") throw new Error("--network must be hsp-testnet or hsk-mainnet");
const mainnet = netName === "hsk-mainnet";
const rail = opt("--rail", "eip3009") as "hsp" | "eip3009";
if (rail !== "hsp" && rail !== "eip3009") throw new Error("--rail must be hsp or eip3009");
if (mainnet && rail === "hsp") throw new Error("HSP has no mainnet: hsk-mainnet uses --rail eip3009");
const hspProxy = opt("--hsp-proxy", "http://127.0.0.1:18888");
const sellerName = opt("--seller", mainnet ? "pixel" : "nova") as "nova" | "pixel" | "ghost";

const r = await startRemotenet({ network: netName, rail });
try {
  const run = `demo-${mainnet ? "mainnet-" : ""}${new Date().toISOString().slice(0, 10)}-${randomBytes(2).toString("hex")}`;
  const dir = join(homedir(), ".supercuts", "demo", run);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const base = { network: netName, relayerUrl: r.relayerUrl, fundingRail: rail, pollMs: 1_500, ...(rail === "hsp" ? { hspUrl: r.hspUrl } : {}) };

  let buyerHome: string, handle: string, wallet: Address, fundTx: string | null = null;
  if (mainnet) {
    buyerHome = join(homedir(), ".supercuts", "hosted", "hsk-mainnet-m1-buyer");
    if (!existsSync(join(buyerHome, "keys", "agent.json"))) throw new Error(`no mainnet M1 buyer home at ${buyerHome} (run e2e:mainnet once)`);
    wallet = walletAccount("mainnet-buyer").address; handle = "m1-buyer";
  } else {
    buyerHome = join(dir, "buyer");
    handle = `buyer-${run.slice(-4)}`;
    await cli.init(buyerHome, { ...base, role: "buyer", handle });
    const reg = await cli.passportRegister(buyerHome, { handle, policy: BUYER_POLICY });
    wallet = reg.wallet as Address;
    await r.setTier(wallet, 1);
    fundTx = await r.fund(wallet, U(fundAmount));
  }

  const auditorHome = join(dir, "auditor");
  const aud = await cli.init(auditorHome, { ...base, role: "auditor" });

  const ownerHome = join(homedir(), ".supercuts", "hosted", mainnet ? "mainnet-owner" : "testnet-owner");
  if (!existsSync(join(ownerHome, "keys", "agent.json"))) throw new Error(`no seller owner home at ${ownerHome}`);
  const seller = r.handle(sellerName);
  const tags = await cli.sellerTagsGenerate(ownerHome, { handle: seller, count: mainnet ? 4 : 10, seller: `${r.sellersUrl}/s/${seller}` });

  const mcp = {
    mcpServers: {
      supercuts: {
        command: process.execPath,
        args: [resolve(root, "mcp-server/src/stdio.ts")],
        env: { SUPERCUTS_ROLE: "buyer", SUPERCUTS_HOME: buyerHome, ...(rail === "hsp" ? { HSP_PROXY_URL: hspProxy } : {}) },
      },
    },
  };
  const mcpFile = join(dir, "buyer.mcp.json");
  writeFileSync(mcpFile, JSON.stringify(mcp, null, 2) + "\n", { mode: 0o600 });

  console.log(JSON.stringify({
    run, dir, network: netName, buyer: { home: buyerHome, handle, wallet, fundTx, funded: mainnet ? null : fundAmount }, auditor: { home: auditorHome, key: aud.auditorKey },
    seller: { handle: seller, url: `${r.sellersUrl}/s/${seller}`, tagsUploaded: tags.uploaded }, ownerHome, mcpFile, rail,
  }, null, 2));
} finally {
  await r.stop();
}
