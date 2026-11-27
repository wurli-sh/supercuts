// Shared helpers for the autonomy tooling (plan §0 rule 4): approvals (H-0), funding (H-2/H-3), .env reading.
// Every command prints JSON and exits non-zero on failure. Nothing here prints a secret.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, erc20Abi, formatUnits, http, parseUnits, type Address } from "viem";

export const root = resolve(import.meta.dirname, "../..");
const readJson = (p: string) => JSON.parse(readFileSync(resolve(root, p), "utf8"));

// ---------- approvals (H-0) ----------
export type Approvals = {
  mainnetDeploy: boolean; publishProvingKeyRelease: boolean; provisionHosting: boolean; deployLanding: boolean;
  maxMainnetSpendUsdc: number; maxMainnetGasHsk: number;
  testnetRehearsalsWithPendingFinality?: string[];
};
const FLAGS = ["mainnetDeploy", "publishProvingKeyRelease", "provisionHosting", "deployLanding"] as const;
const CAPS = ["maxMainnetSpendUsdc", "maxMainnetGasHsk"] as const;

/** Validates an approvals object. Returns the list of problems (empty = valid). */
export function validateApprovals(a: unknown): string[] {
  if (!a || typeof a !== "object" || Array.isArray(a)) return ["approvals must be a JSON object"];
  const o = a as Record<string, unknown>;
  const errs: string[] = [];
  for (const k of FLAGS) if (typeof o[k] !== "boolean") errs.push(`${k} must be true or false`);
  for (const k of CAPS) if (typeof o[k] !== "number" || !Number.isFinite(o[k]) || (o[k] as number) < 0) errs.push(`${k} must be a number >= 0`);
  const exception = "testnetRehearsalsWithPendingFinality";
  if (exception in o && (!Array.isArray(o[exception]) || !(o[exception] as unknown[]).every((file) => typeof file === "string" && /^e2e-hsp-testnet-[\w-]+\.json$/.test(file)))) {
    errs.push(`${exception} must contain hsp-testnet evidence filenames`);
  }
  for (const k of Object.keys(o)) if (!(FLAGS as readonly string[]).includes(k) && !(CAPS as readonly string[]).includes(k) && k !== exception && !k.startsWith("$")) errs.push(`unknown key ${k}`);
  return errs;
}

export function loadApprovals(path = "config/approvals.json"): { ok: true; approvals: Approvals } | { ok: false; errors: string[] } {
  if (!existsSync(resolve(root, path))) return { ok: false, errors: [`${path} missing (H-0): the owner creates it once`] };
  let a: unknown;
  try { a = readJson(path); } catch (e) { return { ok: false, errors: [`${path} is not valid JSON: ${(e as Error).message}`] }; }
  const errors = validateApprovals(a);
  return errors.length ? { ok: false, errors } : { ok: true, approvals: a as Approvals };
}

/** Throws unless the named approval flag is true (used by deploy/provision scripts). */
export function requireApproval(flag: (typeof FLAGS)[number]): Approvals {
  const r = loadApprovals();
  if (!r.ok) throw new Error(`H-0: ${r.errors.join("; ")}`);
  if (r.approvals[flag] !== true) throw new Error(`H-0: config/approvals.json has ${flag}: false; holding this action`);
  return r.approvals;
}

// ---------- funding (H-2 / H-3) ----------
export type Requirement = { step: string; wallet: string; network: string; asset: string; min: string; why: string };
export type FundingConfig = {
  wallets: Record<string, { address: string | null; keyFile: string; create?: string; testnetOnly?: boolean; mainnetOnly?: boolean }>;
  tokens: Record<string, { network: string; address: Address; symbol: string; decimals: number }>;
  requirements: Requirement[];
};
export const loadFunding = (): FundingConfig => readJson("config/funding.json");
export const loadNetworks = (): Record<string, { chainId: number; rpc: string; explorer: string | null }> => readJson("config/networks.json").networks;

/** Static sanity checks on the funding config: testnet-only wallets never appear on mainnet, tokens match networks. */
export function validateFunding(f: FundingConfig, nets = loadNetworks()): string[] {
  const errs: string[] = [];
  for (const r of f.requirements) {
    const w = f.wallets[r.wallet];
    if (!w) errs.push(`requirement references unknown wallet ${r.wallet}`);
    if (!nets[r.network]) errs.push(`unknown network ${r.network}`);
    if (w?.testnetOnly && nets[r.network]?.chainId === 177) errs.push(`${r.wallet} is testnet-only and must never be funded on mainnet`);
    if (w?.mainnetOnly && nets[r.network]?.chainId !== 177) errs.push(`${r.wallet} is mainnet-only and must never be used on a testnet`);
    if (r.asset !== "native") {
      const t = f.tokens[r.asset];
      if (!t) errs.push(`unknown token ${r.asset}`);
      else if (t.network !== r.network) errs.push(`token ${r.asset} is on ${t.network}, requirement is on ${r.network}`);
    }
    if (!/^\d+(\.\d+)?$/.test(r.min)) errs.push(`bad min ${r.min}`);
  }
  return errs;
}

export type StatusRow = Requirement & { address: string | null; unit: string; have: string | null; ok: boolean; note?: string };

export async function fundingStatus(f: FundingConfig, only?: string): Promise<StatusRow[]> {
  const nets = loadNetworks();
  const clients = new Map<string, ReturnType<typeof createPublicClient>>();
  const client = (n: string) => {
    if (!clients.has(n)) clients.set(n, createPublicClient({ transport: http(nets[n].rpc, { timeout: 20_000, retryCount: 1 }) }));
    return clients.get(n)!;
  };
  const rows = f.requirements.filter((r) => !only || r.network === only);
  return Promise.all(rows.map(async (r): Promise<StatusRow> => {
    const address = f.wallets[r.wallet]?.address ?? null;
    const token = r.asset === "native" ? null : f.tokens[r.asset];
    const unit = token ? token.symbol : "HSK";
    const decimals = token ? token.decimals : 18;
    if (!address) return { ...r, address, unit, have: null, ok: false, note: `wallet not created: ${f.wallets[r.wallet]?.create ?? "?"}` };
    try {
      const c = client(r.network);
      const chainId = await c.getChainId();
      if (chainId !== nets[r.network].chainId) return { ...r, address, unit, have: null, ok: false, note: `RPC chain ${chainId} != ${nets[r.network].chainId}` };
      const raw = token
        ? await c.readContract({ address: token.address, abi: erc20Abi, functionName: "balanceOf", args: [address as Address] })
        : await c.getBalance({ address: address as Address });
      return { ...r, address, unit, have: formatUnits(raw, decimals), ok: raw >= parseUnits(r.min, decimals) };
    } catch (e) {
      return { ...r, address, unit, have: null, ok: false, note: `rpc error: ${(e as Error).message.split("\n")[0]}` };
    }
  }));
}

// ---------- .env (git-ignored): read a value without ever printing it ----------
export function envValue(key: string): string | undefined {
  if (process.env[key]) return process.env[key];
  const p = resolve(root, ".env");
  if (!existsSync(p)) return undefined;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[1] === key) return m[2].replace(/^(['"])(.*)\1$/, "$2") || undefined;
  }
  return undefined;
}

export const today = () => new Date().toISOString().slice(0, 10);
export const out = (o: unknown, ok: boolean) => { console.log(JSON.stringify(o, null, 2)); process.exit(ok ? 0 : 1); };
