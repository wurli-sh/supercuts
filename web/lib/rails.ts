import { parseAbiItem, type Hex } from "viem";
import type { ActivityEvent } from "./activity";

/**
 * Tags deposits and public settlements with how their money arrived: through HSP's gateway or directly (EIP-3009).
 *
 * A deposit's funding is the token transfer into its vault; a public settlement's is the transfer from payer to payee.
 * Both land shortly before the pool event (the coordinator claims as soon as the vault holds the amount, D-28; the
 * public record follows the seller's confirmations), so one getLogs window ending at the event's block finds them.
 * The transfer's transaction sender decides the tag. Results are immutable, so they are memoised for the process.
 * A failed lookup leaves the event untagged and is retried on the next load; it never fails the explorer.
 */

const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
/** HSK testnet refuses getLogs ranges above ~5k blocks (lib/chain.ts). */
const WINDOW = 4_999n;

type TransferLog = { transactionHash: Hex | null; blockNumber: bigint | null };
export type RailClient = {
  getLogs(args: { address: Hex; event: typeof TRANSFER; args: { from?: Hex; to?: Hex }; fromBlock: bigint; toBlock: bigint }): Promise<readonly TransferLog[]>;
  getTransaction(args: { hash: Hex }): Promise<{ from: Hex }>;
};

type Resolved = { via: "hsp" | "direct"; fundingTx: Hex } | null;
const memo = new Map<string, Resolved>();
const key = (network: string, e: ActivityEvent) => `${network}:${e.tx}:${e.logIndex}`;

type Fundable = Extract<ActivityEvent, { kind: "depositClaimed" | "publicSettlement" }>;
const fundable = (e: ActivityEvent): e is Fundable => e.kind === "depositClaimed" || e.kind === "publicSettlement";

async function resolve(client: RailClient, asset: Hex, gateway: string, e: Fundable): Promise<Resolved> {
  const logs = await client.getLogs({
    address: asset,
    event: TRANSFER,
    args: e.kind === "depositClaimed" ? { to: e.vault } : { from: e.from, to: e.to },
    fromBlock: e.block > WINDOW ? e.block - WINDOW : 0n,
    toBlock: e.block,
  });
  // The latest transfer at or before the event is the one that funded it.
  const last = logs.filter((l) => l.transactionHash && l.blockNumber !== null && l.blockNumber <= e.block).at(-1);
  if (!last?.transactionHash) return null;
  const tx = await client.getTransaction({ hash: last.transactionHash });
  return { via: tx.from.toLowerCase() === gateway.toLowerCase() ? "hsp" : "direct", fundingTx: last.transactionHash };
}

export async function attachFunding(
  client: RailClient,
  d: { name: string; asset: string | null; hspGateway: string | null },
  events: readonly ActivityEvent[],
  { concurrency = 4 }: { concurrency?: number } = {},
): Promise<ActivityEvent[]> {
  if (!d.hspGateway || !d.asset || !/^0x[0-9a-fA-F]{40}$/.test(d.asset)) return [...events];
  const todo = events.filter((e): e is Fundable => fundable(e) && !memo.has(key(d.name, e)));
  for (let i = 0; i < todo.length; i += concurrency) {
    await Promise.all(
      todo.slice(i, i + concurrency).map(async (e) => {
        try {
          memo.set(key(d.name, e), await resolve(client, d.asset as Hex, d.hspGateway!, e));
        } catch {
          // left untagged; retried on the next load
        }
      }),
    );
  }
  return events.map((e) => {
    const r = fundable(e) ? memo.get(key(d.name, e)) : undefined;
    return r ? { ...e, ...r } : e;
  });
}

/** Test hook: forget memoised results. */
export const clearFundingMemo = () => memo.clear();
