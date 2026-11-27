// pnpm mainnet:preflight: a read-only checklist for the HSK mainnet launch (D-41, D-43). It changes nothing and prints no
// secret. Each item says what is missing and the command that fixes it, in launch order:
//   evidence -> approvals -> wallets -> deploy -> hosting -> M1 on mainnet.
// Exit 0 when everything up to and including the deploy is ready (the deploy itself is the next step), else 1.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createPublicClient, domainSeparator, erc20Abi, formatEther, formatUnits, http, parseEther, parseUnits, type Address } from "viem";
import { loadApprovals, root } from "./lib/ops.ts";
import { m1Evidence, railEvidence } from "./lib/promotion.ts";
import { listPending } from "./lib/deferred-finality.ts";

const read = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf8"));
const net = read("config/networks.json").networks["hsk-mainnet"];
const funding = read("config/funding.json");
const tested = read("config/deployments/hsp-testnet.json");
const pub = createPublicClient({ transport: http(net.rpc, { timeout: 20_000 }) });
// D-41/D-42 at 500 gwei: deploy ~10.2M gas (5.1 HSK) + margin; relayer: passports (3 sellers + buyer) and two M1 runs.
const NEED = { deployerHsk: "6", relayerHsk: "4", buyerUsdc: "1" };

type Item = { item: string; ok: boolean; detail?: unknown; fix?: string; phase: "before-deploy" | "after-deploy" };
const items: Item[] = [];
const add = (phase: Item["phase"], item: string, ok: boolean, detail?: unknown, fix?: string) => items.push({ phase, item, ok, ...(detail !== undefined ? { detail } : {}), ...(ok || !fix ? {} : { fix }) });

// 1. testnet evidence the deploy promotes from
const hsp = railEvidence("hsp", tested), eip = railEvidence("eip3009", tested);
add("before-deploy", "HSP rail e2e passed with finalized disclosures on the current hsp-testnet pool", Boolean(hsp), hsp, "HSP_PROXY_SSH=ubuntu@192.9.173.215 pnpm e2e:testnet --no-finality-wait, then pnpm e2e:finality");
add("before-deploy", "EIP-3009 rail + crash e2e passed with finalized disclosures", Boolean(eip), eip, "pnpm e2e:testnet --rail eip3009 --with-crash --no-finality-wait, then pnpm e2e:finality");
const m1 = m1Evidence(tested);
add("before-deploy", "M1 rehearsed twice on testnet with the same buyer (the 1 recycles)", m1.length >= 2, m1, "pnpm e2e:m1 --no-finality-wait (twice), then pnpm e2e:finality");
const pending = listPending().filter((p) => p.run.status === "pending").map((p) => p.run.id);
add("before-deploy", "no run is still waiting for finality", pending.length === 0, pending, "pnpm e2e:finality (repeat later; exit 2 = still waiting)");

// 2. owner approvals (H-0)
const ap = loadApprovals();
add("before-deploy", "config/approvals.json valid with mainnetDeploy and provisionHosting", ap.ok && ap.approvals.mainnetDeploy && ap.approvals.provisionHosting, ap.ok ? undefined : ap.errors, "owner writes config/approvals.json (pnpm approvals:check prints the example)");

// 3. live chain facts
const chainId = await pub.getChainId().catch(() => 0);
add("before-deploy", "HSK mainnet RPC answers as chain 177", chainId === 177, chainId);
const gwei = Number((await pub.getGasPrice().catch(() => 0n)) / 1_000_000_000n);
add("before-deploy", "gas price is the expected ~500 gwei (D-41)", gwei > 0 && gwei <= 600, `${gwei} gwei`);
const token = net.asset as Address;
const [name, version, sep] = await Promise.all([
  pub.readContract({ address: token, abi: erc20Abi, functionName: "name" }).catch(() => ""),
  pub.readContract({ address: token, abi: [{ type: "function", name: "version", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] }], functionName: "version" }).catch(() => ""),
  pub.readContract({ address: token, abi: [{ type: "function", name: "DOMAIN_SEPARATOR", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] }], functionName: "DOMAIN_SEPARATOR" }).catch(() => "0x"),
]);
add("before-deploy", "USDC.e is EIP-3009 capable and our signer's EIP-712 domain matches the chain", Boolean(name) && sep === domainSeparator({ domain: { name, version, chainId: 177, verifyingContract: token } }), { name, version });

// 4. wallets (the owner funds them; agents never fund their own wallets)
const w = funding.wallets;
const hskOf = async (a: Address) => pub.getBalance({ address: a });
const dep = await hskOf(w.deployer.address), rel = await hskOf(w.relayer.address);
add("before-deploy", `deployer holds >= ${NEED.deployerHsk} HSK on 177`, dep >= parseEther(NEED.deployerHsk), `${formatEther(dep)} HSK`, `owner sends ${NEED.deployerHsk} HSK to ${w.deployer.address}`);
add("before-deploy", `relayer holds >= ${NEED.relayerHsk} HSK on 177`, rel >= parseEther(NEED.relayerHsk), `${formatEther(rel)} HSK`, `owner sends ${NEED.relayerHsk} HSK to ${w.relayer.address}`);
const buyerFile = join(homedir(), ".supercuts/wallets/mainnet-buyer.json");
const buyer = existsSync(buyerFile) ? (JSON.parse(readFileSync(buyerFile, "utf8")).address as Address) : undefined;
add("before-deploy", "mainnet buyer wallet exists", Boolean(buyer), buyer, "node scripts/gen-wallet.mjs mainnet-buyer, then add it to config/funding.json");
if (buyer) {
  const bal = await pub.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [buyer] });
  add("before-deploy", `mainnet buyer holds >= ${NEED.buyerUsdc} USDC.e (no HSK needed, D-26)`, bal >= parseUnits(NEED.buyerUsdc, 6), `${formatUnits(bal, 6)} USDC.e`, `owner sends ${NEED.buyerUsdc} USDC.e to ${buyer}`);
}

// 5. after the deploy: the mainnet hosting pair and the M1 run
const deployed = existsSync(resolve(root, "config/deployments/hsk-mainnet.json"));
add("after-deploy", "hsk-mainnet deployment recorded", deployed, undefined, "DEPLOYER_PK=... RELAYER=<relayer address> node scripts/deploy.ts hsk-mainnet");
const health = async (u: string) => { try { const r = await fetch(`${u}/health`, { signal: AbortSignal.timeout(15_000) }); return r.ok ? ((await r.json()) as { network?: string }) : null; } catch { return null; } };
const relH = await health("https://supercuts-seoul-relayer-mainnet.onrender.com");
add("after-deploy", "mainnet relayer and sellers hosted and serving hsk-mainnet", relH?.network === "hsk-mainnet", relH, "HOSTED_ENV=mainnet pnpm provision:render --apply");
const mainM1 = existsSync(resolve(root, "docs/evidence")) ? readdirSync(resolve(root, "docs/evidence")).filter((f) => /^e2e-hsk-mainnet-m1-/.test(f) && read(`docs/evidence/${f}`).pass === true) : [];
add("after-deploy", "M1 passed on mainnet", mainM1.length > 0, mainM1, "pnpm hosting:warm (HOSTED_ENV=mainnet), then pnpm e2e:mainnet --no-finality-wait, then pnpm e2e:finality");

const before = items.filter((i) => i.phase === "before-deploy");
const ready = before.every((i) => i.ok);
const next = items.find((i) => !i.ok);
console.log(JSON.stringify({ readyToDeploy: ready, next: next ? { item: next.item, fix: next.fix } : null, items }, null, 2));
process.exit(ready ? 0 : 1);
