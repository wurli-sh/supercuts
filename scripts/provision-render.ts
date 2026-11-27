// pnpm provision:render [--apply]   (H-4, D-7, P2.7; the supercuts-walrus deploy pattern)
// Creates the render.yaml services with the Render CLI (it cannot create Blueprints or edit env vars of existing services),
// deploys the pushed HEAD and registers the hosted sellers' passports. Uses the existing `render login`; no API key.
//   1. secrets from ~/.supercuts/hosted/testnet.json (Supabase role passwords from provision:supabase, state keys and seller
//      agent keys generated once here); the relayer key from ~/.supercuts/wallets/relayer.json;
//   2. `render services create` for each missing service, with the Blueprint's env vars and its sync:false secrets;
//   3. `render deploys create <id> --commit <HEAD> --wait` (HEAD must be on origin/main: Render builds from GitHub);
//   4. once the relayer is healthy: registers nova / pixel / ghost through it (owner = the local owner home
//      ~/.supercuts/hosted/testnet-owner, endpoint = the sellers URL) and sets tiers 1 / 1 / 0 with the attester key.
// Without --apply it prints the plan (names, env keys, no values). Never prints a secret.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { privateKeyToAccount } from "viem/accounts";
import { hexToBytes, type Address, type Hex } from "viem";
import { initCrypto } from "@supercuts/core";
import { loadDeployment, network, publicClient, supercutsPassportAbi, waitFor, walletClient } from "@supercuts/evm";
import { initHome, notePublicKey, readKeys, signRequest, HttpRelayer, type Policy } from "@supercuts/coordinator";
import { newTransportKeys } from "@supercuts/transport";
import { loadApprovals, out, root } from "./lib/ops.ts";
import { loadSecrets, newHex32, roleUrl, saveSecrets } from "./lib/hosted-secrets.ts";
import { SELLER_POLICY } from "./lib/localnet.ts";

const apply = process.argv.includes("--apply");
const ENV = process.env.HOSTED_ENV ?? "testnet";
if (ENV !== "testnet" && ENV !== "mainnet") throw new Error("HOSTED_ENV must be testnet or mainnet");
const REPO = "https://github.com/wurli-sh/supercuts-seoul";
// D-43: HOSTED_ENV=mainnet creates a second pair for hsk-mainnet. It shares the Supabase project and roles with testnet
// (never new role passwords: that would break the testnet pair) and keeps its rows apart with STORE_AGENT_PREFIX.
const MAINNET = ENV === "mainnet";
const NETWORK = MAINNET ? "hsk-mainnet" : "hsp-testnet";
const SUFFIX = MAINNET ? "-mainnet" : "";
const PREFIX = MAINNET ? "hsk-mainnet:" : "";
const RAIL = MAINNET ? "eip3009" : "hsp";
const NAMES = { relayer: `supercuts-seoul-relayer${SUFFIX}`, sellers: `supercuts-seoul-sellers${SUFFIX}` } as const;
const SELLERS = [{ handle: "nova", tier: 1 }, { handle: "pixel", tier: 1 }, { handle: "ghost", tier: 0 }] as const;
const ownerHome = join(homedir(), ".supercuts", "hosted", `${ENV}-owner`);

type Svc = { id: string; name: string; repo: string; url: string };
const render = (args: string[], capture = true) => {
  const r = spawnSync("render", args, { encoding: "utf8", timeout: 1_800_000, stdio: ["ignore", capture ? "pipe" : "inherit", "pipe"] });
  if (r.status !== 0) throw new Error(`render ${args.slice(0, 2).join(" ")} failed: ${(r.stderr ?? "").split("\n").filter(Boolean).slice(-3).join(" | ").replace(/[A-Z_]+=\S+/g, "<env>")}`);
  return r.stdout ?? "";
};
const services = (): Svc[] => (JSON.parse(render(["services", "--output", "json"])) as { service?: Record<string, any> }[])
  .filter((x) => x.service).map(({ service: s }) => ({ id: s!.id, name: s!.name, repo: s!.repo ?? "", url: s!.serviceDetails?.url ?? "" }));

// --- preconditions ---
const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const pushed = execFileSync("git", ["branch", "-r", "--contains", head], { cwd: root, encoding: "utf8" }).includes("origin/main");
const sec = loadSecrets(ENV);
if (MAINNET) sec.supabase ??= loadSecrets("testnet").supabase;
const problems: string[] = [];
if (!existsSync(join(root, "config/deployments", `${NETWORK}.json`))) problems.push(`no ${NETWORK} deployment yet (config/deployments/${NETWORK}.json); deploy the contracts first`);
if (MAINNET) { const ap = loadApprovals(); if (!ap.ok || ap.approvals.provisionHosting !== true) problems.push("H-0: config/approvals.json needs provisionHosting: true"); }
if (!sec.supabase) problems.push("run `pnpm provision:supabase --apply` first (no role passwords)");
if (!existsSync(join(homedir(), ".supercuts/wallets/relayer.json"))) problems.push("~/.supercuts/wallets/relayer.json missing");
if (!pushed) problems.push(`HEAD ${head.slice(0, 7)} is not on origin/main; push first (Render builds from GitHub)`);
const existing = services();
const ours = (name: string) => existing.find((s) => s.name === name && s.repo.replace(/\.git$/, "") === REPO);
const clash = existing.filter((s) => Object.values(NAMES).includes(s.name as never) && s.repo.replace(/\.git$/, "") !== REPO);
if (clash.length) problems.push(`services named ${clash.map((s) => s.name).join(", ")} exist for another repo; refusing`);

const relayerUrl = ours(NAMES.relayer)?.url || `https://${NAMES.relayer}.onrender.com`;
const sellersUrl = ours(NAMES.sellers)?.url || `https://${NAMES.sellers}.onrender.com`;
const plan = {
  repo: REPO, commit: head, network: NETWORK,
  relayer: { name: NAMES.relayer, exists: Boolean(ours(NAMES.relayer)), env: ["NODE_ENV", "SERVICE", "NETWORK", "MIGRATE", ...(PREFIX ? ["STORE_AGENT_PREFIX"] : []), "DATABASE_URL*", "SUPERCUTS_STATE_KEY*", "RELAYER_PRIVATE_KEY*"] },
  sellers: { name: NAMES.sellers, exists: Boolean(ours(NAMES.sellers)), env: ["NODE_ENV", "SERVICE", "NETWORK", "MIGRATE", ...(PREFIX ? ["STORE_AGENT_PREFIX"] : []), "SELLER_ORIGIN", "RELAYER_URL", "DATABASE_URL*", "SUPERCUTS_STATE_KEY*", "SELLER_AGENTS*"] },
  sellerPassports: SELLERS.map((s) => `${s.handle} (tier ${s.tier}) -> ${sellersUrl}/s/${s.handle}`),
  note: "* = secret, set only at creation (the Render CLI cannot update env vars of an existing service)",
};
if (!apply || problems.length) out({ ok: problems.length === 0, dryRun: !apply, problems, plan }, problems.length === 0);

// --- secrets generated once ---
await initCrypto();
sec.stateKeys ??= { relayer: newHex32(), sellers: newHex32() };
sec.sellerAgents ??= SELLERS.map((s) => ({ handle: s.handle, walletKey: `0x${newHex32()}` as Hex, noteKey: `0x${newHex32()}` as Hex, transportKey: `0x${newHex32()}` as Hex }));
saveSecrets(sec);
const relayerKey = JSON.parse(readFileSync(join(homedir(), ".supercuts/wallets/relayer.json"), "utf8")).privateKey as Hex;
const d = loadDeployment(NETWORK);
if (privateKeyToAccount(relayerKey).address.toLowerCase() !== String(d.relayer).toLowerCase()) throw new Error("relayer key is not the deployment's attester");

const base = ["--type", "web_service", "--repo", REPO, "--branch", "main", "--root-directory", ".", "--runtime", "docker", "--region", "singapore", "--plan", "free", "--health-check-path", "/health", "--auto-deploy", "--confirm", "--output", "json"];
const envArgs = (e: Record<string, string>) => Object.entries(e).flatMap(([k, v]) => ["--env-var", `${k}=${v}`]);
const created: string[] = [];
const ensure = (name: string, env: Record<string, string>): { id: string; url: string } => {
  const s = ours(name);
  if (s) return { id: s.id, url: s.url };
  type Created = { id: string; serviceDetails?: { url?: string } };
  const j = JSON.parse(render(["services", "create", "--name", name, ...base, ...envArgs(env)])) as Created | { service: Created };
  const c = "service" in j ? j.service : j;
  created.push(name);
  return { id: c.id, url: c.serviceDetails?.url ?? `https://${name}.onrender.com` };
};
const rel = ensure(NAMES.relayer, {
  NODE_ENV: "production", SERVICE: "relayer", NETWORK, MIGRATE: "0", ...(PREFIX ? { STORE_AGENT_PREFIX: PREFIX } : {}),
  DATABASE_URL: roleUrl(sec.supabase!, "supercuts_relayer"), SUPERCUTS_STATE_KEY: sec.stateKeys.relayer, RELAYER_PRIVATE_KEY: relayerKey,
});
// the sellers must reach the relayer's actual URL (Render adds a suffix when a subdomain is taken)
const sel = ensure(NAMES.sellers, {
  NODE_ENV: "production", SERVICE: "sellers", NETWORK, MIGRATE: "0", ...(PREFIX ? { STORE_AGENT_PREFIX: PREFIX } : {}), SELLER_ORIGIN: sellersUrl, RELAYER_URL: rel.url,
  DATABASE_URL: roleUrl(sec.supabase!, "supercuts_sellers"), SUPERCUTS_STATE_KEY: sec.stateKeys.sellers, SELLER_AGENTS: JSON.stringify(sec.sellerAgents),
});

// deploy HEAD (a just-created service also starts its first build; --wait follows the newest deploy)
const relayerId = rel.id, sellersId = sel.id;
for (const id of [relayerId, sellersId]) render(["deploys", "create", id, "--commit", head, "--wait", "--confirm", "--output", "text"]);
const now = services();
const rUrl = now.find((s) => s.id === relayerId)?.url ?? relayerUrl;
const sUrl = now.find((s) => s.id === sellersId)?.url ?? sellersUrl;
const health = async (u: string) => { for (let i = 0; i < 30; i++) { try { const r = await fetch(`${u}/health`, { signal: AbortSignal.timeout(20_000) }); if (r.ok) return (await r.json()) as Record<string, unknown>; } catch { /* waking */ } await new Promise((r) => setTimeout(r, 10_000)); } return null; };
const rh = await health(rUrl);
if (!rh) out({ ok: false, error: `relayer ${rUrl} not healthy after deploy`, created }, false);

// seller passports: owner = local owner home, endpoint = hosted sellers URL
if (!existsSync(join(ownerHome, "keys", "agent.json"))) initHome(ownerHome, { role: "seller", network: NETWORK, relayerUrl: rUrl, fundingRail: RAIL, pollMs: 1_500 });
const owner = readKeys(ownerHome).wallet.address;
const net = network(NETWORK);
const pub = publicClient(net);
const attester = walletClient(net, privateKeyToAccount(relayerKey));
const relayer = new HttpRelayer(rUrl);
const passports: Record<string, unknown>[] = [];
for (const s of SELLERS) {
  const a = sec.sellerAgents.find((x) => x.handle === s.handle)!;
  const wallet = privateKeyToAccount(a.walletKey);
  const resolved = (await pub.readContract({ address: d.passport, abi: supercutsPassportAbi, functionName: "resolve", args: [s.handle] })) as Address;
  if (resolved !== "0x0000000000000000000000000000000000000000") { passports.push({ handle: s.handle, wallet: resolved, already: true }); continue; }
  const keys = { wallet, noteKey: hexToBytes(a.noteKey), transport: newTransportKeys(hexToBytes(a.transportKey)) };
  const nk = notePublicKey(keys);
  const policy: Policy = { ...SELLER_POLICY, minCounterpartyTier: s.tier === 0 ? 0 : 1 };
  const req = await signRequest(`register@${net.chainId}`, wallet, {
    owner, handle: s.handle, wallet: wallet.address, transportKey: keys.transport.publicKey, noteKeyX: nk[0].toString(), noteKeyY: nk[1].toString(), endpoint: `${sUrl}/s/${s.handle}`,
    policy: { perDealLimit: policy.perDealLimit.toString(), dailyLimit: policy.dailyLimit.toString(), minCounterpartyTier: policy.minCounterpartyTier, shieldedAbove: policy.shieldedAbove.toString(), allowPublic: policy.allowPublic },
  });
  const tx = (await relayer.register(req)).txHash;
  await waitFor(pub, tx, { blocks: 1 });
  if (s.tier > 0) await waitFor(pub, await attester.writeContract({ address: d.passport, abi: supercutsPassportAbi, functionName: "setTier", args: [wallet.address, s.tier] }), { blocks: 1 });
  passports.push({ handle: s.handle, wallet: wallet.address, registerTx: tx, tier: s.tier });
}
const sh = await health(sUrl);
const ok = Boolean(rh?.ok) && Boolean(sh?.ok);
out({ ok, created, relayer: { id: relayerId, url: rUrl, health: rh }, sellers: { id: sellersId, url: sUrl, health: sh }, owner, ownerHome: ownerHome.replace(homedir(), "~"), passports }, ok);
