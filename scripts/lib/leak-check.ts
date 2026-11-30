// Privacy leak check (P2.8). Backs the claim that the chain shows neither the price nor the payee of a shielded deal.
// Scope: every transaction touching the pool or passport during the deal (funding, claimDeposit, transferPrivate,
// withdrawals). Search input: calldata, every log's topics and data. Values are searched as 32-byte ABI words and as
// raw hex on byte boundaries.
// LIMITS: this catches plaintext leaks only. Timing and amount-pattern correlation are out of its scope
// (docs/privacy-model.md).
import { decodeEventLog, isAddressEqual, type Address, type Hex, type Transaction, type TransactionReceipt } from "viem";
import { erc20Abi, supercutsShieldedPoolAbi } from "@supercuts-seoul/evm";
import { FIXED_AMOUNTS, MAX_HSP_FEE } from "@supercuts-seoul/core";

export interface TxRecord { role: "funding" | "claim" | "transfer" | "withdraw"; tx: Pick<Transaction, "hash" | "from" | "to" | "input">; receipt: Pick<TransactionReceipt, "logs"> }
export interface LeakInput { txs: TxRecord[]; sellerWallet: Address; buyerWallet: Address; dealAmount: bigint; changeAmount: bigint; relayer: Address; pool: Address; asset: Address }
export interface LeakFinding { tx: Hex; role: string; what: string; where: string }

const word = (v: bigint) => v.toString(16).padStart(64, "0");
const addrWord = (a: Address) => a.slice(2).toLowerCase().padStart(64, "0");
const rawHex = (v: bigint) => { const h = v.toString(16); return h.length % 2 ? `0${h}` : h; };
function hits(hay: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) if (i % 2 === 0) out.push(i);
  return out;
}

export function checkLeaks(i: LeakInput): LeakFinding[] {
  if (FIXED_AMOUNTS.includes(i.dealAmount) || FIXED_AMOUNTS.includes(i.changeAmount)) throw new Error("deal and change amounts must not be fixed amounts, or the check proves nothing");
  const findings: LeakFinding[] = [];
  for (const r of i.txs) {
    const blobs: { where: string; hex: string; allowBuyer: boolean }[] = [];
    const input = r.tx.input.slice(2).toLowerCase();
    // funding: the buyer may appear only as the `from` of the funding transfer (calldata word 0 after the selector, Transfer topic 1)
    const fundingFrom = r.role === "funding" ? input.slice(8, 72) : null;
    blobs.push({ where: "calldata", hex: fundingFrom && fundingFrom === addrWord(i.buyerWallet) ? input.slice(0, 8) + "x".repeat(64) + input.slice(72) : input, allowBuyer: false });
    for (const [n, l] of r.receipt.logs.entries()) {
      l.topics.forEach((t, k) => {
        const isFundingFrom = r.role === "funding" && k === 1 && isAddressEqual(l.address, i.asset) && t!.slice(2).toLowerCase() === addrWord(i.buyerWallet);
        blobs.push({ where: `log${n}.topic${k}`, hex: isFundingFrom ? "" : t!.slice(2).toLowerCase(), allowBuyer: false });
      });
      blobs.push({ where: `log${n}.data`, hex: l.data.slice(2).toLowerCase(), allowBuyer: false });
    }
    const needles: [string, string[]][] = [
      ["seller wallet", [i.sellerWallet.slice(2).toLowerCase()]],
      ["buyer wallet", [i.buyerWallet.slice(2).toLowerCase()]],
      ["deal amount", [word(i.dealAmount), rawHex(i.dealAmount)]],
      ["change amount", [word(i.changeAmount), rawHex(i.changeAmount)]],
    ];
    for (const b of blobs) for (const [what, forms] of needles) {
      if (forms.some((f) => f.length >= 6 && hits(b.hex, f).length)) findings.push({ tx: r.tx.hash, role: r.role, what, where: b.where });
    }
    // structural rules
    if ((r.role === "transfer" || r.role === "withdraw" || r.role === "claim") && !isAddressEqual(r.tx.from, i.relayer)) findings.push({ tx: r.tx.hash, role: r.role, what: "sender is not the relayer", where: "tx.from" });
    for (const l of r.receipt.logs) {
      if (isAddressEqual(l.address, i.pool)) {
        try {
          const ev = decodeEventLog({ abi: supercutsShieldedPoolAbi, data: l.data, topics: l.topics });
          if (ev.eventName === "DepositClaimed" && !FIXED_AMOUNTS.includes(ev.args.amount)) findings.push({ tx: r.tx.hash, role: r.role, what: "credited deposit not a fixed amount", where: "DepositClaimed" });
          if (ev.eventName === "NoteWithdrawn" && !FIXED_AMOUNTS.includes(ev.args.amount)) findings.push({ tx: r.tx.hash, role: r.role, what: "withdraw not a fixed amount", where: "NoteWithdrawn" });
        } catch { /* other */ }
      }
      if (r.role === "funding" && isAddressEqual(l.address, i.asset)) {
        try {
          const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
          if (ev.eventName === "Transfer" && !FIXED_AMOUNTS.some((f) => ev.args.value >= f && ev.args.value <= f + MAX_HSP_FEE)) findings.push({ tx: r.tx.hash, role: r.role, what: "funding exceeds fixed amount + MAX_HSP_FEE", where: "Transfer" });
        } catch { /* other */ }
      }
    }
  }
  return findings;
}

/** Self-test: the check must catch a planted leak (a fixture tx whose calldata carries the seller address). */
export function selfTest(base: Omit<LeakInput, "txs">): boolean {
  const planted: TxRecord = {
    role: "transfer",
    tx: { hash: `0x${"ab".repeat(32)}`, from: base.relayer, to: base.pool, input: `0xdeadbeef${addrWord(base.sellerWallet)}` as Hex },
    receipt: { logs: [] },
  };
  const clean: TxRecord = { ...planted, tx: { ...planted.tx, input: `0xdeadbeef${"00".repeat(32)}` as Hex } };
  return checkLeaks({ ...base, txs: [planted] }).some((f) => f.what === "seller wallet") && checkLeaks({ ...base, txs: [clean] }).length === 0;
}
