import type { LocalAccount, Address, Hex } from "viem";
import { babyJubPublicKey, type BabyJubKey } from "@supercuts-seoul/core";
import type { Store } from "@supercuts-seoul/store";
import { Contracts, type Deployment, type NetworkConfig, type Public } from "@supercuts-seoul/evm";
import { noProver, type PoolInfo, type Prover } from "@supercuts-seoul/shielded";
import type { AgenticClient } from "@supercuts-seoul/hsp";
import type { TransportKeys } from "@supercuts-seoul/transport";
import type { RelayerApi } from "./relayer-api.ts";

export interface AgentKeys {
  wallet: LocalAccount;
  noteKey: Uint8Array; // BabyJub private key (agreement signatures)
  transport: TransportKeys;
}
export const notePublicKey = (k: AgentKeys): BabyJubKey => babyJubPublicKey(k.noteKey);

export interface Timing { step: string; ms: number }
export interface CoordinatorDeps {
  store: Store;
  net: NetworkConfig;
  deployment: Deployment;
  pub: Public;
  keys: AgentKeys;
  relayer: RelayerApi;
  prover?: Prover; // local processes only (D-29)
  hsp?: () => Promise<AgenticClient>;
  fundingRail?: "hsp" | "eip3009";
  /** Crash-test hook: throws at a named point (e.g. "after-journal:transfer"). */
  crashAt?: (point: string) => void;
  pollMs?: number;
  log?: (event: string, data?: Record<string, unknown>) => void;
  onTiming?: (t: Timing) => void;
}

export class Ctx {
  readonly d: CoordinatorDeps;
  readonly contracts: Contracts;
  constructor(d: CoordinatorDeps) {
    this.d = d;
    this.contracts = new Contracts(d.pub, d.deployment);
  }
  get store() { return this.d.store; }
  get wallet(): Address { return this.d.keys.wallet.address; }
  get prover(): Prover { return this.d.prover ?? noProver; }
  get rail(): "hsp" | "eip3009" { return this.d.fundingRail ?? this.d.net.fundingRail; }
  get pollMs(): number { return this.d.pollMs ?? 500; }
  pool(): PoolInfo {
    return { chainId: this.d.net.chainId, pool: this.d.deployment.pool, verifierVersion: this.d.deployment.verifierVersion, asset: this.d.deployment.asset };
  }
  crash(point: string): void {
    this.d.crashAt?.(point);
  }
  log(event: string, data?: Record<string, unknown>): void {
    this.d.log?.(event, data);
  }
  async timed<T>(step: string, fn: () => Promise<T>): Promise<T> {
    const t0 = Date.now();
    try { return await fn(); } finally { this.d.onTiming?.({ step, ms: Date.now() - t0 }); }
  }
  async passport(wallet: Address) {
    const p = await this.contracts.passportOf(wallet);
    if (p.owner === "0x0000000000000000000000000000000000000000") return null;
    return { ...p, wallet, noteKey: [p.noteKeyX, p.noteKeyY] as BabyJubKey, transportKey: p.transportKey as Hex, tier: Number(p.tier) };
  }
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
