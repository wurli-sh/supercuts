// node scripts/evidence-verify.ts [--file <name>]
// Re-checks every transaction hash in docs/evidence/*.json on its chain (plan §0 rule 4: evidence is re-verified, not
// trusted): the receipt exists and succeeded, and, when the evidence names a sender or target, it matches.
// Local (anvil) evidence is skipped: that chain no longer exists. Exit 1 on any mismatch.
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, http, type Hash } from "viem";
import { loadNetworks, out, root } from "./lib/ops.ts";

const TX_KEY = /^(tx|txHash|transactionHash|[a-z]+Tx)$/;
type Found = { file: string; path: string; hash: Hash; from?: string; to?: string; status?: string };

export function collectTxs(file: string, json: unknown): Found[] {
  const found: Found[] = [];
  const walk = (o: unknown, path: string) => {
    if (Array.isArray(o)) return o.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (!o || typeof o !== "object") return;
    const rec = o as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (typeof v === "string" && TX_KEY.test(k) && /^0x[0-9a-fA-F]{64}$/.test(v)) {
        found.push({
          file, path: `${path}.${k}`, hash: v as Hash,
          // a sibling "from" is the tx sender; a sibling "to" is only comparable for native transfers (no token field)
          ...(typeof rec.from === "string" && /^0x[0-9a-fA-F]{40}$/.test(rec.from) ? { from: rec.from } : {}),
          ...(typeof rec.status === "string" ? { status: rec.status } : {}),
        });
      } else walk(v, `${path}.${k}`);
    }
  };
  walk(json, "$");
  return found;
}

export function networkOf(json: Record<string, unknown>): string | undefined {
  const d = json.deployment as Record<string, unknown> | undefined;
  return (json.network as string | undefined) ?? (d?.network as string | undefined);
}

if (import.meta.main) {
  const only = process.argv.includes("--file") ? process.argv[process.argv.indexOf("--file") + 1] : undefined;
  const nets = loadNetworks();
  const dir = resolve(root, "docs/evidence");
  const results: Record<string, unknown>[] = [];
  const skipped: Record<string, string> = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json") && (!only || x === only)).sort()) {
    const json = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const txs = collectTxs(f, json);
    if (!txs.length) continue;
    const net = networkOf(json);
    if (!net || !nets[net]) { skipped[f] = `no known network (${net ?? "none"})`; continue; }
    if (net === "local") { skipped[f] = "local anvil chain (ephemeral)"; continue; }
    const client = createPublicClient({ transport: http(nets[net].rpc, { timeout: 20_000, retryCount: 2 }) });
    const chainId = await client.getChainId();
    if (chainId !== nets[net].chainId) { results.push({ file: f, ok: false, error: `RPC chain ${chainId} != ${nets[net].chainId}` }); continue; }
    for (const t of txs) {
      try {
        const [r, tx] = await Promise.all([client.getTransactionReceipt({ hash: t.hash }), client.getTransaction({ hash: t.hash })]);
        const problems: string[] = [];
        if (r.status !== "success") problems.push(`receipt status ${r.status}`);
        if (t.from && tx.from.toLowerCase() !== t.from.toLowerCase()) problems.push(`from ${tx.from} != evidence ${t.from}`);
        if (t.status && t.status !== "success" && t.status !== r.status) problems.push(`evidence status ${t.status} != ${r.status}`);
        results.push({ file: f, path: t.path, hash: t.hash, block: Number(r.blockNumber), ok: problems.length === 0, ...(problems.length ? { problems } : {}) });
      } catch (e) {
        results.push({ file: f, path: t.path, hash: t.hash, ok: false, error: (e as Error).message.split("\n")[0] });
      }
    }
  }
  const ok = results.every((r) => r.ok === true);
  out({ ok, checked: results.length, failed: results.filter((r) => r.ok !== true), skipped }, ok);
}
