import { createPublicClient, createWalletClient, http, type Account, type Address, type PublicClient, type WalletClient, type Transport, type Chain } from "viem";
import { supercutsPassportAbi, supercutsShieldedPoolAbi } from "./abi/index.ts";
import { chainOf, type Deployment, type NetworkConfig } from "./config.ts";

export type Public = PublicClient<Transport, Chain>;
export type Wallet = WalletClient<Transport, Chain, Account>;

export function publicClient(n: NetworkConfig): Public {
  return createPublicClient({ chain: chainOf(n), transport: http(n.rpc, { retryCount: 3 }) }) as Public;
}
export function walletClient(n: NetworkConfig, account: Account): Wallet {
  return createWalletClient({ chain: chainOf(n), account, transport: http(n.rpc, { retryCount: 3 }) });
}

export const erc20Abi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "version", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] },
  {
    type: "function", name: "transferWithAuthorization", stateMutability: "nonpayable",
    inputs: [
      { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }, { name: "v", type: "uint8" }, { name: "r", type: "bytes32" }, { name: "s", type: "bytes32" },
    ],
    outputs: [],
  },
  { type: "function", name: "authorizationState", stateMutability: "view", inputs: [{ name: "a", type: "address" }, { name: "n", type: "bytes32" }], outputs: [{ type: "bool" }] },
  { type: "event", name: "Transfer", inputs: [{ name: "from", type: "address", indexed: true }, { name: "to", type: "address", indexed: true }, { name: "value", type: "uint256", indexed: false }] },
] as const;

/** Read-side contract helpers bound to one deployment. */
export class Contracts {
  readonly pub: Public;
  readonly d: Deployment;
  constructor(pub: Public, d: Deployment) {
    this.pub = pub;
    this.d = d;
  }
  depositAddress(commitment: bigint, amount: bigint): Promise<Address> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "depositAddress", args: [commitment, amount] });
  }
  balanceOf(who: Address): Promise<bigint> {
    return this.pub.readContract({ address: this.d.asset, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  }
  accountedBalance(): Promise<bigint> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "accountedBalance" });
  }
  nextLeafIndex(): Promise<bigint> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "nextLeafIndex" });
  }
  inserted(commitment: bigint): Promise<boolean> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "insertedCommitments", args: [commitment] });
  }
  dealConsumed(dealNullifier: bigint): Promise<boolean> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "consumedDeals", args: [dealNullifier] });
  }
  noteConsumed(nullifier: bigint): Promise<boolean> {
    return this.pub.readContract({ address: this.d.pool, abi: supercutsShieldedPoolAbi, functionName: "consumedNotes", args: [nullifier] });
  }
  passportOf(wallet: Address) {
    return this.pub.readContract({ address: this.d.passport, abi: supercutsPassportAbi, functionName: "passportOf", args: [wallet] });
  }
  policyOf(wallet: Address) {
    return this.pub.readContract({ address: this.d.passport, abi: supercutsPassportAbi, functionName: "policyOf", args: [wallet] });
  }
  resolve(handle: string): Promise<Address> {
    return this.pub.readContract({ address: this.d.passport, abi: supercutsPassportAbi, functionName: "resolve", args: [handle] });
  }
  checkDeal(buyer: Address, seller: Address, amount: bigint, mode: 0 | 1) {
    return this.pub.readContract({ address: this.d.passport, abi: supercutsPassportAbi, functionName: "checkDeal", args: [buyer, seller, amount, mode] });
  }
  /** Every registered wallet, from Registered events. */
  async registeredWallets(chunk = 1_000): Promise<{ wallet: Address; handle: string }[]> {
    const latest = await this.pub.getBlockNumber();
    const out: { wallet: Address; handle: string }[] = [];
    for (let from = BigInt(this.d.deployedAtOrBeforeBlock ?? 0) - 50n < 0n ? 0n : BigInt(this.d.deployedAtOrBeforeBlock) - 50n; from <= latest; from += BigInt(chunk)) {
      const to = from + BigInt(chunk) - 1n > latest ? latest : from + BigInt(chunk) - 1n;
      const logs = await this.pub.getContractEvents({ address: this.d.passport, abi: supercutsPassportAbi, eventName: "Registered", fromBlock: from, toBlock: to });
      for (const l of logs) out.push({ wallet: l.args.wallet as Address, handle: l.args.handle as string });
    }
    return out;
  }
}
