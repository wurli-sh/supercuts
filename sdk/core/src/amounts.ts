import networksJson from "../../../config/networks.json" with { type: "json" };

export const DECIMALS = 6;
export const UNIT = 10n ** BigInt(DECIMALS);
/** D-22: deposit and withdraw amounts, in base units. */
export const FIXED_AMOUNTS: readonly bigint[] = networksJson.FIXED_AMOUNTS_USDC.map((n) => BigInt(n) * UNIT);
export const MAX_HSP_FEE: bigint = parseUnits(networksJson.MAX_HSP_FEE_USDC);
export const MAX_NOTE = FIXED_AMOUNTS[FIXED_AMOUNTS.length - 1];

export const isFixedAmount = (v: bigint): boolean => FIXED_AMOUNTS.includes(v);
/** Smallest fixed amount >= v, or undefined above the largest. */
export const smallestFixedAtLeast = (v: bigint): bigint | undefined => FIXED_AMOUNTS.find((f) => f >= v);

/** "3.7" -> 3700000n (6 decimals). */
export function parseUnits(s: string): bigint {
  if (!/^\d+(\.\d{1,6})?$/.test(s)) throw new Error(`bad amount ${s}`);
  const [i, f = ""] = s.split(".");
  return BigInt(i) * UNIT + BigInt(f.padEnd(DECIMALS, "0"));
}
export function formatUnits(v: bigint): string {
  const i = v / UNIT;
  const f = (v % UNIT).toString().padStart(DECIMALS, "0").replace(/0+$/, "");
  return f ? `${i}.${f}` : `${i}`;
}
