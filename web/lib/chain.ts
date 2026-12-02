import "server-only";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { createPublicClient, http, type Log } from "viem";
import { chunkRanges, decodeActivity, summarize, type Summary } from "./activity";
import { fixtureLogs } from "./fixture";
import { freshCache } from "./fresh-cache";
import { SERVICES, type Deployment } from "./generated/config";

/** HSK testnet answers "block range too large" above ~5k blocks per getLogs (5,001 ok, 10,000 refused on 2026-11-24). */
const CHUNK = 5_000n;

// testnet.hsk.xyz resolves to 3 IPv6 + 3 IPv4 Cloudflare addresses. Node's happy eyeballs gives each 250 ms; where IPv6
// does not route and the IPv4 handshake is slower, every attempt times out (ETIMEDOUT in ~800 ms) while curl works.
// 1.5 s per attempt fixed it (6/6 vs 1/5 on 2026-11-24). Affects all server fetches, including the health probes.
setDefaultAutoSelectFamilyAttemptTimeout(1_500);
const CONCURRENCY = 3;

/** Per-network memo of logs already read, so a warm server only asks for the blocks since the last read. */
const memo = new Map<string, { to: bigint; logs: Log[] }>();

export const fixtureMode = () => process.env.SC_EXPLORER_FIXTURE === "1";

async function readLogs(d: Deployment): Promise<{ logs: Log[]; head: bigint }> {
  if (fixtureMode()) return { logs: fixtureLogs(d.pool, d.passport), head: 140n };
  const client = createPublicClient({ transport: http(d.rpc, { timeout: 20_000, retryCount: 3 }) });
  const head = await client.getBlockNumber();
  const prev = memo.get(d.name);
  const from = prev ? prev.to + 1n : BigInt(d.fromBlock);
  const ranges = chunkRanges(from, head, CHUNK);
  const fresh: Log[] = [];
  for (let i = 0; i < ranges.length; i += CONCURRENCY) {
    const batch = await Promise.all(ranges.slice(i, i + CONCURRENCY).map(([a, b]) => client.getLogs({ address: [d.pool, d.passport], fromBlock: a, toBlock: b })));
    for (const logs of batch) fresh.push(...logs);
  }
  const logs = [...(prev?.logs ?? []), ...fresh];
  memo.set(d.name, { to: head, logs });
  return { logs, head };
}

export type PoolActivity = { network: string; head: string; fetchedAt: string; fixture: boolean; summary: Summary };

async function load(d: Deployment): Promise<PoolActivity> {
  const { logs, head } = await readLogs(d);
  return { network: d.name, head: head.toString(), fetchedAt: new Date().toISOString(), fixture: fixtureMode(), summary: summarize(decodeActivity(logs), { feedSize: 200 }) };
}

/** JSON-safe: bigints become strings. Used both for the cache and the API route. */
export function toJson<T>(v: T): unknown {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
}

/**
 * At most 15 s old. Not `unstable_cache`: its stale-while-revalidate answered the first visitor after a quiet period
 * with the previous visit's data (48 minutes old on 2026-12-02). The log memo above keeps each reload incremental.
 * The key carries the network and the mode, so fixture data and chain data never share a cache entry.
 */
const fresh = freshCache<unknown>(15_000);
const cached = (key: string, d: Deployment) => fresh(key, async () => toJson(await load(d)));

/** Never fakes data: an RPC failure is returned as an error for the page to show. */
export async function getPoolActivity(d: Deployment): Promise<{ ok: true; data: SerializedActivity } | { ok: false; error: string }> {
  try {
    return { ok: true, data: (await cached(`${d.name}:${fixtureMode() ? "fixture" : d.chainId}`, d)) as SerializedActivity };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.split("\n")[0]! : String(e) };
  }
}

export type ServiceHealth = { key: string; label: string; url: string; ok: boolean; status: number | null; ms: number; network: string | null };

async function probe(s: (typeof SERVICES)[number]): Promise<ServiceHealth> {
  const t = Date.now();
  if (fixtureMode()) return { ...s, ok: true, status: 200, ms: 0, network: "fixture" };
  try {
    const r = await fetch(new URL("/health", s.url), { signal: AbortSignal.timeout(8_000), redirect: "error", next: { revalidate: 30 } });
    const body = (await r.json().catch(() => null)) as { network?: string } | null;
    return { ...s, ok: r.ok, status: r.status, ms: Date.now() - t, network: body?.network ?? null };
  } catch {
    return { ...s, ok: false, status: null, ms: Date.now() - t, network: null };
  }
}

export const getServiceHealth = (network: string) => Promise.all(SERVICES.filter((s) => s.network === network).map(probe));

/** Summary after the JSON round trip: every bigint is a decimal string. */
type Str<T> = T extends bigint ? string : T extends (infer U)[] ? Str<U>[] : T extends object ? { [K in keyof T]: Str<T[K]> } : T;
export type SerializedActivity = Str<PoolActivity>;
