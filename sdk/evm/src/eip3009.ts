// EIP-3009 transferWithAuthorization: the payer signs, anyone (the relayer) submits. Agents hold no gas (D-26).
import { hexToSignature, type Account, type Address, type Hex } from "viem";
import { randomBytes } from "node:crypto";
import { erc20Abi, type Public } from "./clients.ts";

export interface Authorization { from: Address; to: Address; value: bigint; validAfter: bigint; validBefore: bigint; nonce: Hex }
export const authorizationTypes = {
  TransferWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
  ],
} as const;

/** The token's EIP-712 domain, read from chain (MockUSDC3009 has no version(): "2", like FiatToken v2). */
export async function tokenDomain(pub: Public, token: Address) {
  const [name, version] = await Promise.all([
    pub.readContract({ address: token, abi: erc20Abi, functionName: "name" }),
    pub.readContract({ address: token, abi: erc20Abi, functionName: "version" }).catch(() => "2"),
  ]);
  return { name, version, chainId: await pub.getChainId(), verifyingContract: token };
}

export async function signAuthorization(pub: Public, token: Address, account: Account, to: Address, value: bigint, ttlSeconds = 3600): Promise<{ authorization: Authorization; signature: Hex }> {
  if (!account.signTypedData) throw new Error("account cannot sign typed data");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const authorization: Authorization = { from: account.address, to, value, validAfter: 0n, validBefore: now + BigInt(ttlSeconds), nonce: `0x${randomBytes(32).toString("hex")}` };
  const signature = await account.signTypedData({ domain: await tokenDomain(pub, token), types: authorizationTypes, primaryType: "TransferWithAuthorization", message: authorization });
  return { authorization, signature };
}
export function splitSignature(sig: Hex): { v: number; r: Hex; s: Hex } {
  const s = hexToSignature(sig);
  return { v: Number(s.v ?? BigInt(27 + (s.yParity ?? 0))), r: s.r, s: s.s };
}
